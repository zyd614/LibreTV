// 文件选择和 OpenList 均由浏览器直连。列表不可持久化，临时地址只在开始播放时获取。
const DriveLibrary = (() => {
    const pageSize=80;
    const storage='driveResumeV1';
    const maxAge=90*86400000;
    const videoName=name=>/\.(?:mp4|m4v|mov|mkv|webm|ogv|m3u8)$/i.test(name);
    const safePart=part=>typeof part==='string' && !!part && !/[/\\\0-\x1f]/.test(part) && !/^\.\.?$/.test(part);

    function endpoint(raw) {
        const url=Library.web(raw);
        if (!url) return '';
        const u=new URL(url);
        if (u.origin===location.origin || u.search || u.hash || /%2f|%5c/i.test(u.pathname)) return '';
        return u.href.replace(/\/+$/,'');
    }
    function pathOf(raw) {
        const parts=raw.split('/').filter(Boolean);
        if (!parts.every(safePart)) throw Error('文件夹路径无效');
        return '/'+parts.join('/');
    }

    function connect(address,token,password) {
        const base=endpoint(address);
        if (!base) throw Error('请填写 OpenList 的 HTTPS 站点地址，不含查询参数');
        async function request(method,path,page,refresh,signal) {
            const headers={'Content-Type':'application/json'};
            if (token) headers.Authorization=token;
            const task=new AbortController();
            const abort=()=>task.abort();
            if (signal.aborted) throw Error('操作已取消');
            const timer=setTimeout(abort,15000);
            signal.addEventListener('abort',abort,{once:true});
            try {
                const response=await fetch(base+'/api/fs/'+method,{
                    method:'POST',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',
                    cache:'no-store',headers,signal:task.signal,
                    body:JSON.stringify({path: pathOf(path),password,page,per_page:pageSize,refresh})
                });
                const reply=response.ok ? JSON.parse(await Library.readText(response,4*1024*1024)) : {code:response.status};
                if ([401,403].includes(reply.code)) throw Error('访问被拒绝，请断开后检查只读令牌或目录密码');
                if (reply.code===404) throw Error('文件或目录不存在，请刷新目录');
                if (reply.code!==200 || !reply.data) throw Error('OpenList 未返回可用数据，请核对地址和访问权限');
                return reply.data;
            } catch (error) {
                if (task.signal.aborted) throw Error('连接超时或已取消，请重试');
                if (error instanceof TypeError || error instanceof SyntaxError)
                    throw Error('无法读取 OpenList，请确认地址正确，且服务允许本站跨域访问');
                throw error;
            } finally {
                signal.removeEventListener('abort',abort);
                clearTimeout(timer);
            }
        }
        async function list(path,page,signal) {
            if (!Number.isSafeInteger(page) || page<1) throw Error('页码无效');
            const data=await request('list',path,page,false,signal);
            if (data.content!=null && !Array.isArray(data.content)) throw Error('目录数据格式错误');
            const entries=[];
            for (const item of data.content||[]) {
                if (!safePart(item?.name) || (!item.is_dir && !videoName(item.name))) continue;
                const key=pathOf(path+'/'+item.name);
                entries.push({name:item.name,folder:!!item.is_dir,path:key,base,
                    size:Number(item.size)||0,modified:String(item.modified||'')});
            }
            return {entries,more:!!data.content?.length && Number(data.total)>page*pageSize};
        }
        async function resolve(item,signal,refresh=false) {
            if (item.base!==base || item.folder) throw Error('请重新选择文件');
            const data=await request('get',item.path,1,refresh,signal);
            if (data.is_dir || data.name!==item.name || (item.size && data.size && item.size!==Number(data.size)))
                throw Error('文件已变更，请重新选择');
            if (typeof data.raw_url!=='string' || !data.raw_url.trim()) throw Error('该网盘未提供视频直链，请使用系统文件选择器');
            return data.raw_url;
        }
        return {list,resolve};
    }

    function localFiles(files) {
        const list=Array.from(files).filter(file=>!file.name.toLowerCase().endsWith('.m3u8') &&
            (file.type?.startsWith('video/') || videoName(file.name)));
        const collator=new Intl.Collator('zh-CN',{numeric:true});
        return list.map(file=>({file,name:file.webkitRelativePath||file.name}))
            .sort((a,b)=>collator.compare(a.name,b.name));
    }

    // 保留用来区分文件的查询参数，忽略会轮换的签名字段。地址、文件名和令牌不写入存储。
    async function resumeKey(item) {
        let parts;
        if (item.file) parts=['file',item.file.webkitRelativePath||item.file.name,item.file.size,item.file.lastModified];
        else if (item.base) parts=['openlist',item.base,item.path,item.size,item.modified];
        else {
            const url=new URL(item.url);
            url.hash='';
            if (videoName(url.pathname)) {
                for (const k of [...url.searchParams.keys()]) {
                    if (/^(?:sign(?:ature)?|token|access_token|auth|expires?|expiration|policy|key-pair-id|x-amz-.+|x-oss-.+)$/i.test(k))
                        url.searchParams.delete(k);
                }
            }
            url.searchParams.sort();
            parts=['direct',url.href];
        }
        return sha256(JSON.stringify(parts));
    }
    function records() {
        const data=Library.read(storage,{});
        return Object.fromEntries(Object.entries(data||{}).filter(([k,v])=>/^[\da-f]{64}$/.test(k) &&
            Number.isFinite(v?.at) && Date.now()-v.at<maxAge && Number.isFinite(v.duration) && Number.isFinite(v.position)));
    }
    function remember(key,position,duration,ended=false) {
        if (!key || !Number.isFinite(position) || !Number.isFinite(duration) || duration<=0) return;
        const data=records();
        delete data[key];
        if (!ended && position>=3 && position<duration-Math.min(15,duration*.05))
            data[key]={at:Date.now(),duration,position};
        try { Library.save(storage,Object.fromEntries(Object.entries(data).slice(-100))); } catch {}
    }
    function resume(record,duration) {
        if (!record || !Number.isFinite(duration) || duration<=0 || !Number.isFinite(record.duration) ||
            Math.abs(record.duration-duration)>Math.max(1,Math.min(10,duration*.01))) return 0;
        return record.position>=3 && record.position<duration-Math.min(15,duration*.05) ? record.position : 0;
    }
    function saved(key) { return key ? records()[key] : null; }
    function clear() { try { localStorage.removeItem(storage); } catch {} }

    function mountBrowser(panel,onSelect,onDisconnect) {
        const {element,button}=Library;
        panel.innerHTML='<summary>连接 OpenList 网盘</summary>'+
            '<form autocomplete="off" class="drive-connect">'+
            '<p class="feature-help">仅连接你信任的服务。凭据只发送给填写的站点，关闭窗口后清除。请勿使用管理员令牌。</p>'+
            '<label>站点地址<input type="url" placeholder="https://cloud.example.com" autocomplete="off" required></label>'+
            '<label>起始目录<input type="text" value="/" autocomplete="off"></label>'+
            '<label>只读令牌（可选）<input type="password" autocomplete="off"></label>'+
            '<label>目录密码（可选）<input type="password" autocomplete="off"></label>'+
            '<button type="submit" class="action-primary">读取目录</button></form>';
        const summary=panel.querySelector('summary');
        const form=panel.querySelector('form');
        const [address,folder,token,password]=form.querySelectorAll('input');
        const status=element('p',undefined,'feature-help');
        status.setAttribute('role','status');
        const body=element('div');
        const menu=element('div',undefined,'drive-menu');
        const listing=element('div',undefined,'drive-files');
        const up=button('上一级',()=>navigate(stack.at(-2),1,-1));
        const disconnect=button('断开',reset);
        const retry=button('重试',()=>navigate(...lastRequest));
        const prev=button('上一页',()=>navigate(stack.at(-1),page-1));
        const next=button('下一页',()=>navigate(stack.at(-1),page+1));
        menu.append(up,prev,next,retry,disconnect);
        body.append(menu,listing);
        body.hidden=true;
        panel.append(status,body);
        let remote,request,lastRequest,stack=[],page=1;
        function reset() {
            request?.abort();
            request=null;
            if (remote) onDisconnect(remote);
            remote=null;
            stack=[];
            lastRequest=null;
            summary.textContent='连接 OpenList 网盘';
            form.reset();
            token.value=password.value='';
            form.hidden=false;
            body.hidden=true;
            listing.replaceChildren();
            status.textContent='';
        }
        async function navigate(path,target=1,step=0) {
            request?.abort();
            lastRequest=[path,target,step];
            const job=request=new AbortController();
            status.textContent='正在读取目录…';
            retry.hidden=true;
            up.disabled=prev.disabled=next.disabled=true;
            listing.replaceChildren();
            try {
                const {entries,more}=await remote.list(path,target,job.signal);
                if (job.signal.aborted) return;
                if (step<0) stack.pop();
                if (step>0 || !stack.length) stack.push(path);
                page=target;
                up.disabled=stack.length<2;
                prev.hidden=next.hidden=target===1 && !more;
                prev.disabled=target<=1;
                next.disabled=!more;
                status.textContent=path+' · 第 '+page+' 页';
                const collator=new Intl.Collator('zh-CN',{numeric:true});
                entries.sort((a,b)=>Number(b.folder)-Number(a.folder)||collator.compare(a.name,b.name));
                const films=entries.filter(v=>!v.folder);
                for (const entry of entries) {
                    const action=button(entry.name,()=>{
                        if (entry.folder) navigate(entry.path,1,1);
                        else {
                            onSelect(films,films.indexOf(entry),remote);
                            panel.open=false;
                        }
                    });
                    action.append(element('small',entry.folder?'目录 ›':'播放'));
                    listing.append(action);
                }
                if (!entries.length) listing.append(element('p','此页没有文件夹或支持的视频。','feature-help'));
                listing.scrollTop=0;
            } catch (error) {
                if (job.signal.aborted) return;
                status.textContent=error.message;
                retry.hidden=false;
                up.disabled=stack.length<2;
            }
        }
        form.onsubmit=e=>{
            e.preventDefault();
            try {
                const root=pathOf(folder.value.trim());
                remote=connect(address.value.trim(),token.value.trim(),password.value);
                token.value=password.value='';
                summary.textContent='网盘目录 · '+new URL(address.value).hostname;
                form.hidden=true;
                body.hidden=false;
                navigate(root);
            } catch (error) { status.textContent=error.message; }
        };
        return reset;
    }

    return {connect,pathOf,endpoint,localFiles,resumeKey,remember,resume,saved,clear,mountBrowser};
})();
