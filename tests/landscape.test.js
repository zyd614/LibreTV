import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const script=readFileSync(new URL('../js/landscape.js',import.meta.url),'utf8');

function setup(live=false) {
    function node(attrs={}) {
        const classes=new Set();
        return Object.assign({
            classList:{add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k),
                toggle:(k,on)=>on?classes.add(k):classes.delete(k)},
            addEventListener(type,fn){this[type]=fn;}
        },attrs);
    }
    const calls=[];
    const dialog=live?node({open:true}):null;
    const button=node({getAttribute:()=>live?'liveScreen':'playerContainer'});
    const frame=node({append(el){this.exit=el;}});
    const video={currentTime:45,paused:false};
    const host=node({
        querySelector:s=>s==='video'?video:frame,closest:()=>dialog,
        getBoundingClientRect:()=>({top:0,bottom:200})
    });
    const mobile=node({matches:true}),portrait=node({matches:true});
    const orientation=node({
        type:'portrait-primary',
        async lock(type){calls.push(type);throw Error('Unavailable');},
        unlock(){calls.push('unlock');}
    });
    const window=node({screen:{orientation}});
    const document=node({
        getElementById:id=>id==='landscapeButton'?button:host,createElement:()=>node(),querySelector:()=>null,
        async exitFullscreen(){this.fullscreenElement=null;this.fullscreenchange();}
    });
    const art={emit(){}};
    vm.runInNewContext(script,{window,document,art,innerHeight:760,navigator:{maxTouchPoints:5},
        matchMedia:q=>q.includes('portrait')?portrait:mobile,setTimeout(){},clearTimeout(){}});
    return {button,host,frame,video,art,dialog,portrait,orientation,calls,document,player:window.LandscapePlayer};
}

test('点播全屏请求被拒绝仍能横屏，实体屏幕旋转后取消额外旋转并校正触控方向',async()=>{
    const {button,host,frame,art,video,portrait,player}=setup();
    host.requestFullscreen=async()=>{throw Error('denied');};
    button.onclick();
    await Promise.resolve();
    assert.ok(player.active && frame.classList.contains('rotate-frame') && art.isRotate);
    portrait.matches=false;
    portrait.change();
    assert.ok(player.active && !frame.classList.contains('rotate-frame') && !art.isRotate);
    frame.exit.onclick();
    assert.equal(player.active,false);
    assert.equal(video.currentTime,45);
});

test('直播系统全屏锁定方向失败仍横屏，系统返回清理锁定和弹窗样式',()=>{
    const {button,host,frame,dialog,document,calls,player}=setup(true);
    host.requestFullscreen=async()=>{document.fullscreenElement=host;document.fullscreenchange();};
    button.onclick();
    assert.ok(frame.classList.contains('rotate-frame') && dialog.classList.contains('watch-landscape'));
    document.fullscreenElement=null;
    document.fullscreenchange();
    assert.equal(player.active,false);
    assert.equal(dialog.classList.contains('watch-landscape'),false);
    assert.deepEqual(calls,['landscape','unlock']);
    button.onclick();
    dialog.close();
    assert.equal(document.fullscreenElement,null);
    assert.equal(player.active,false);
});

test('自动横屏只响应正在播放的可见视频，转回竖屏还原，手动横屏可按返回退出',()=>{
    const {dialog,video,player,orientation,button}=setup(true);
    orientation.type='landscape-primary';
    video.paused=true;
    orientation.change();
    assert.equal(player.active,false);
    video.paused=false;
    orientation.change();
    assert.equal(player.active,true);
    orientation.type='portrait-primary';
    orientation.change();
    assert.equal(player.active,false);
    button.onclick();
    orientation.change();
    assert.equal(player.active,true);
    let prevented=false;
    dialog.cancel({preventDefault:()=>{prevented=true;}});
    assert.ok(prevented && !player.active && dialog.open);
});
