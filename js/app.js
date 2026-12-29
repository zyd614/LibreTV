// 全局变量
const DEFAULT_SELECTED_API_VERSION = 'all-builtins-v10';
const V6_SOURCES = ['muji','lovedan','yzzy'];
const LEGACY_DEFAULT_SELECTED_APIS = ["tyyszy", "bfzy", "dyttzy", "ruyi"];

function getDefaultSelectedAPIs() {
    if (typeof API_SITES === 'undefined') {
        return [...LEGACY_DEFAULT_SELECTED_APIS];
    }

    return Object.keys(API_SITES).filter(apiKey => !API_SITES[apiKey].adult && !API_SITES[apiKey].optional);
}

function hasSameApiSet(left, right) {
    if (!Array.isArray(left) || left.length !== right.length) {
        return false;
    }

    const rightSet = new Set(right);
    return left.every(apiId => rightSet.has(apiId));
}

function readSelectedAPIs() {
    const storedValue = localStorage.getItem('selectedAPIs');
    if (!storedValue) {
        return getDefaultSelectedAPIs();
    }

    try {
        const parsedValue = JSON.parse(storedValue);
        return Array.isArray(parsedValue) ? parsedValue.filter(key => key !== 'youtube') : getDefaultSelectedAPIs();
    } catch (error) {
        console.warn('Invalid selectedAPIs storage:', error);
        return getDefaultSelectedAPIs();
    }
}

let selectedAPIs = readSelectedAPIs(); // 默认选中资源
let customAPIs = JSON.parse(localStorage.getItem('customAPIs') || '[]'); // 存储自定义API列表

// 添加当前播放的集数索引
let currentEpisodeIndex = 0;
// 添加当前视频的所有集数
let currentEpisodes = [];
// 添加当前视频的标题
let currentVideoTitle = '';
// 全局变量用于倒序状态
let episodesReversed = false;

function escapeSearchHtmlAttribute(value) {
    return String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function initializeDefaultSettings() {
    const hasInitializedDefaults = localStorage.getItem('hasInitializedDefaults');
    const defaultsVersion = localStorage.getItem('selectedApiDefaultsVersion');
    const storedSelectedAPIs = localStorage.getItem('selectedAPIs');
    let shouldUseAllBuiltInAPIs = !hasInitializedDefaults;

    if (!shouldUseAllBuiltInAPIs && defaultsVersion !== DEFAULT_SELECTED_API_VERSION) {
        // 只迁移之前的默认选项，保留用户手动勾选的子集和自定义源。
        const v9Defaults = getDefaultSelectedAPIs().filter(id => !['yaya','diyi','shandian','kuaiche','suoni'].includes(id));
        const v8Defaults = v9Defaults.filter(id => id !== 'dazhong');
        const v7Defaults = v8Defaults.filter(id => !['wsy','maotai'].includes(id));
        const v6Defaults = v7Defaults.filter(id => id !== 'xigua');
        const currentDefaults = v6Defaults.filter(id => !V6_SOURCES.includes(id));
        const v2Defaults = currentDefaults.filter(id => !API_SITES[id].qualitySource && id !== 'changzhang');
        const previousDefaults = ({
            'all-builtins-v9': v9Defaults,
            'all-builtins-v8': v8Defaults,
            'all-builtins-v7': v7Defaults,
            'all-builtins-v6': v6Defaults,
            'all-builtins-v5': currentDefaults,
            'all-builtins-v4': currentDefaults,
            'all-builtins-v3': currentDefaults.filter(id => id !== 'nasa'),
            'all-builtins-v2': v2Defaults,
            'all-builtins-v1': v2Defaults.filter(id => !['hongniu', 'jinying', 'huya'].includes(id))
        })[defaultsVersion] || LEGACY_DEFAULT_SELECTED_APIS;
        shouldUseAllBuiltInAPIs = !storedSelectedAPIs || hasSameApiSet(selectedAPIs, previousDefaults) ||
            (defaultsVersion === 'all-builtins-v2' && hasSameApiSet(selectedAPIs, [...v2Defaults, 'archive']));
    }

    if (shouldUseAllBuiltInAPIs) selectedAPIs = getDefaultSelectedAPIs();
    if (shouldUseAllBuiltInAPIs || storedSelectedAPIs?.includes('"youtube"')) {
        localStorage.setItem('selectedAPIs', JSON.stringify(selectedAPIs));
    }
    localStorage.removeItem('cinemaVerified');

    if (!hasInitializedDefaults) {
        localStorage.setItem('yellowFilterEnabled', 'true');
        localStorage.setItem(PLAYER_CONFIG.adFilteringStorage, 'true');
        localStorage.setItem('doubanEnabled', 'true');
        localStorage.setItem('hasInitializedDefaults', 'true');
    }

    localStorage.setItem('selectedApiDefaultsVersion', DEFAULT_SELECTED_API_VERSION);
}

// 页面初始化
document.addEventListener('DOMContentLoaded', function () {
    initializeDefaultSettings();

    // 初始化API复选框
    initAPICheckboxes();

    // 初始化自定义API列表
    renderCustomAPIsList();

    // 初始化显示选中的API数量
    updateSelectedApiCount();

    // 渲染搜索历史
    renderSearchHistory();

    // 设置黄色内容过滤器开关初始状态
    const yellowFilterToggle = document.getElementById('yellowFilterToggle');
    if (yellowFilterToggle) {
        yellowFilterToggle.checked = localStorage.getItem('yellowFilterEnabled') === 'true';
    }

    // 设置广告过滤开关初始状态
    const adFilterToggle = document.getElementById('adFilterToggle');
    if (adFilterToggle) {
        adFilterToggle.checked = localStorage.getItem(PLAYER_CONFIG.adFilteringStorage) !== 'false'; // 默认为true
    }

    // 设置事件监听器
    setupEventListeners();

    // 初始检查成人API选中状态
    setTimeout(checkAdultAPIsSelected, 100);
});

// 初始化API复选框
function initAPICheckboxes() {
    const container = document.getElementById('apiCheckboxes');
    container.innerHTML = '';

    // 添加普通API组标题
    const normaldiv = document.createElement('div');
    normaldiv.id = 'normaldiv';
    normaldiv.className = 'grid grid-cols-2 gap-2';
    const normalTitle = document.createElement('div');
    normalTitle.className = 'api-group-title';
    normalTitle.textContent = '普通资源';
    normaldiv.appendChild(normalTitle);

    // 创建普通API源的复选框
    Object.keys(API_SITES).forEach(apiKey => {
        const api = API_SITES[apiKey];
        if (api.adult) return; // 跳过成人内容API，稍后添加

        const checked = selectedAPIs.includes(apiKey);

        const checkbox = document.createElement('div');
        checkbox.className = 'flex items-center';
        checkbox.title = api.name+(api.indexOnly?' · 通过本站片库检索':'');
        checkbox.innerHTML = `
            <input type="checkbox" id="api_${apiKey}" 
                   class="form-checkbox h-3 w-3 text-blue-600 bg-[#222] border border-[#333]" 
                   ${checked ? 'checked' : ''} 
                   data-api="${apiKey}">
            <label for="api_${apiKey}" class="ml-1 text-xs text-gray-400 truncate">${escapeSearchHtmlAttribute(api.name)}${api.optional ? ' · 可选' : ''}</label>
        `;
        normaldiv.appendChild(checkbox);

        // 添加事件监听器
        checkbox.querySelector('input').addEventListener('change', function () {
            updateSelectedAPIs();
            checkAdultAPIsSelected();
        });
    });
    container.appendChild(normaldiv);

    // 添加成人API列表
    addAdultAPI();

    // 初始检查成人内容状态
    checkAdultAPIsSelected();
}

// 添加成人API列表
function addAdultAPI() {
    // 仅在隐藏设置为false时添加成人API组
    if (!HIDE_BUILTIN_ADULT_APIS && (localStorage.getItem('yellowFilterEnabled') === 'false')) {
        const container = document.getElementById('apiCheckboxes');

        // 添加成人API组标题
        const adultdiv = document.createElement('div');
        adultdiv.id = 'adultdiv';
        adultdiv.className = 'grid grid-cols-2 gap-2';
        const adultTitle = document.createElement('div');
        adultTitle.className = 'api-group-title adult';
        adultTitle.innerHTML = `黄色资源采集站 <span class="adult-warning">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
        </span>`;
        adultdiv.appendChild(adultTitle);

        // 创建成人API源的复选框
        Object.keys(API_SITES).forEach(apiKey => {
            const api = API_SITES[apiKey];
            if (!api.adult) return; // 仅添加成人内容API

            const checked = selectedAPIs.includes(apiKey);

            const checkbox = document.createElement('div');
            checkbox.className = 'flex items-center';
            checkbox.innerHTML = `
                <input type="checkbox" id="api_${apiKey}" 
                       class="form-checkbox h-3 w-3 text-blue-600 bg-[#222] border border-[#333] api-adult" 
                       ${checked ? 'checked' : ''} 
                       data-api="${apiKey}">
                <label for="api_${apiKey}" class="ml-1 text-xs text-pink-400 truncate">${escapeSearchHtmlAttribute(api.name)}</label>
            `;
            adultdiv.appendChild(checkbox);

            // 添加事件监听器
            checkbox.querySelector('input').addEventListener('change', function () {
                updateSelectedAPIs();
                checkAdultAPIsSelected();
            });
        });
        container.appendChild(adultdiv);
    }
}

// 检查是否有成人API被选中
function checkAdultAPIsSelected() {
    // 查找所有内置成人API复选框
    const adultBuiltinCheckboxes = document.querySelectorAll('#apiCheckboxes .api-adult:checked');

    // 查找所有自定义成人API复选框
    const customApiCheckboxes = document.querySelectorAll('#customApisList .api-adult:checked');

    const hasAdultSelected = adultBuiltinCheckboxes.length > 0 || customApiCheckboxes.length > 0;

    const yellowFilterToggle = document.getElementById('yellowFilterToggle');
    const yellowFilterContainer = yellowFilterToggle.closest('div').parentNode;
    const filterDescription = yellowFilterContainer.querySelector('p.filter-description');

    // 如果选择了成人API，禁用黄色内容过滤器
    if (hasAdultSelected) {
        yellowFilterToggle.checked = false;
        yellowFilterToggle.disabled = true;
        localStorage.setItem('yellowFilterEnabled', 'false');

        // 添加禁用样式
        yellowFilterContainer.classList.add('filter-disabled');

        // 修改描述文字
        if (filterDescription) {
            filterDescription.innerHTML = '<strong class="text-pink-300">选中黄色资源站时无法启用此过滤</strong>';
        }

        // 移除提示信息（如果存在）
        const existingTooltip = yellowFilterContainer.querySelector('.filter-tooltip');
        if (existingTooltip) {
            existingTooltip.remove();
        }
    } else {
        // 启用黄色内容过滤器
        yellowFilterToggle.disabled = false;
        yellowFilterContainer.classList.remove('filter-disabled');

        // 恢复原来的描述文字
        if (filterDescription) {
            filterDescription.innerHTML = '过滤"伦理片"等黄色内容';
        }

        // 移除提示信息
        const existingTooltip = yellowFilterContainer.querySelector('.filter-tooltip');
        if (existingTooltip) {
            existingTooltip.remove();
        }
    }
}

// 渲染自定义API列表
function renderCustomAPIsList() {
    const container = document.getElementById('customApisList');
    if (!container) return;

    if (customAPIs.length === 0) {
        container.innerHTML = '<p class="text-xs text-gray-500 text-center my-2">未添加自定义API</p>';
        return;
    }

    container.innerHTML = '';
    customAPIs.forEach((api, index) => {
        const apiItem = document.createElement('div');
        apiItem.className = 'flex items-center justify-between p-1 mb-1 bg-[#222] rounded';
        const textColorClass = api.isAdult ? 'text-pink-400' : 'text-white';
        const adultTag = api.isAdult ? '<span class="text-xs text-pink-400 mr-1">(18+)</span>' : '';
        // 新增 detail 地址显示
        const detailLine = api.detail ? `<div class="text-xs text-gray-400 truncate">detail: ${escapeSearchHtmlAttribute(api.detail)}</div>` : '';
        apiItem.innerHTML = `
            <div class="flex items-center flex-1 min-w-0">
                <input type="checkbox" id="custom_api_${index}" 
                       class="form-checkbox h-3 w-3 text-blue-600 mr-1 ${api.isAdult ? 'api-adult' : ''}" 
                       ${selectedAPIs.includes('custom_' + index) ? 'checked' : ''} 
                       data-custom-index="${index}">
                <div class="flex-1 min-w-0">
                    <div class="text-xs font-medium ${textColorClass} truncate">
                        ${adultTag}${escapeSearchHtmlAttribute(api.name)}
                    </div>
                    <div class="text-xs text-gray-500 truncate">${escapeSearchHtmlAttribute(api.url)}</div>
                    ${detailLine}
                </div>
            </div>
            <div class="flex items-center">
                <button class="text-blue-500 hover:text-blue-700 text-xs px-1" onclick="editCustomApi(${index})">✎</button>
                <button class="text-red-500 hover:text-red-700 text-xs px-1" onclick="removeCustomApi(${index})">✕</button>
            </div>
        `;
        container.appendChild(apiItem);
        apiItem.querySelector('input').addEventListener('change', function () {
            updateSelectedAPIs();
            checkAdultAPIsSelected();
        });
    });
}

// 编辑自定义API
function editCustomApi(index) {
    if (index < 0 || index >= customAPIs.length) return;
    const api = customAPIs[index];
    document.getElementById('customApiName').value = api.name;
    document.getElementById('customApiUrl').value = api.url;
    document.getElementById('customApiDetail').value = api.detail || '';
    const isAdultInput = document.getElementById('customApiIsAdult');
    if (isAdultInput) isAdultInput.checked = api.isAdult || false;
    const form = document.getElementById('addCustomApiForm');
    if (form) {
        form.classList.remove('hidden');
        const buttonContainer = form.querySelector('div:last-child');
        buttonContainer.innerHTML = `
            <button onclick="updateCustomApi(${index})" class="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1 rounded text-xs">更新</button>
            <button onclick="cancelEditCustomApi()" class="bg-[#444] hover:bg-[#555] text-white px-3 py-1 rounded text-xs">取消</button>
        `;
    }
}

// 更新自定义API
function updateCustomApi(index) {
    if (index < 0 || index >= customAPIs.length) return;
    const nameInput = document.getElementById('customApiName');
    const urlInput = document.getElementById('customApiUrl');
    const detailInput = document.getElementById('customApiDetail');
    const isAdultInput = document.getElementById('customApiIsAdult');
    const name = nameInput.value.trim();
    let url = urlInput.value.trim();
    const detail = detailInput ? detailInput.value.trim() : '';
    const isAdult = isAdultInput ? isAdultInput.checked : false;
    if (!name || !url) {
        showToast('请输入API名称和链接', 'warning');
        return;
    }
    if (!/^https?:\/\/.+/.test(url)) {
        showToast('API链接格式不正确，需以http://或https://开头', 'warning');
        return;
    }
    if (url.endsWith('/')) url = url.slice(0, -1);
    if (duplicateSite(url,index)) return;
    if (cmsAddress(customAPIs[index].url)!==cmsAddress(url)) TVSettings.restore('custom_'+index);
    customAPIs[index] = { name, url, detail, isAdult };
    localStorage.setItem('customAPIs', JSON.stringify(customAPIs));
    renderCustomAPIsList();
    checkAdultAPIsSelected();
    restoreAddCustomApiButtons();
    nameInput.value = '';
    urlInput.value = '';
    if (detailInput) detailInput.value = '';
    if (isAdultInput) isAdultInput.checked = false;
    document.getElementById('addCustomApiForm').classList.add('hidden');
    showToast('已更新自定义API: ' + name, 'success');
}

// 取消编辑自定义API
function cancelEditCustomApi() {
    // 清空表单
    document.getElementById('customApiName').value = '';
    document.getElementById('customApiUrl').value = '';
    document.getElementById('customApiDetail').value = '';
    const isAdultInput = document.getElementById('customApiIsAdult');
    if (isAdultInput) isAdultInput.checked = false;

    // 隐藏表单
    document.getElementById('addCustomApiForm').classList.add('hidden');

    // 恢复添加按钮
    restoreAddCustomApiButtons();
}

// 恢复自定义API添加按钮
function restoreAddCustomApiButtons() {
    const form = document.getElementById('addCustomApiForm');
    const buttonContainer = form.querySelector('div:last-child');
    buttonContainer.innerHTML = `
        <button onclick="addCustomApi()" class="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1 rounded text-xs">添加</button>
        <button onclick="cancelAddCustomApi()" class="bg-[#444] hover:bg-[#555] text-white px-3 py-1 rounded text-xs">取消</button>
    `;
}

// 更新选中的API列表
function updateSelectedAPIs() {
    // 获取所有内置API复选框
    const builtInApiCheckboxes = document.querySelectorAll('#apiCheckboxes input:checked');

    // 获取选中的内置API
    const builtInApis = Array.from(builtInApiCheckboxes).map(input => input.dataset.api);

    // 获取选中的自定义API
    const customApiCheckboxes = document.querySelectorAll('#customApisList input:checked');
    const customApiIndices = Array.from(customApiCheckboxes).map(input => 'custom_' + input.dataset.customIndex);

    // 合并内置和自定义API
    selectedAPIs = [...builtInApis, ...customApiIndices];

    // 保存到localStorage
    localStorage.setItem('selectedAPIs', JSON.stringify(selectedAPIs));

    // 更新显示选中的API数量
    updateSelectedApiCount();
    window.HomeFilms?.refresh();
}

// 更新选中的API数量显示
function updateSelectedApiCount() {
    const countEl = document.getElementById('selectedApiCount');
    if (countEl) {
        countEl.textContent = selectedAPIs.length;
        const status=document.getElementById('siteStatus');
        if (status) {
            const paused=selectedAPIs.filter(k=>TVSettings.paused(k)).length;
            const active=TVSettings.active(selectedAPIs).length;
            status.textContent='参与搜索 '+active+(paused?' · 暂停 '+paused:'');
        }
    }
}

// 全选或取消全选API
function selectAllAPIs(selectAll = true, excludeAdult = false) {
    const checkboxes = document.querySelectorAll('#apiCheckboxes input[type="checkbox"]');

    checkboxes.forEach(checkbox => {
        if (excludeAdult && checkbox.classList.contains('api-adult')) {
            checkbox.checked = false;
        } else {
            checkbox.checked = selectAll;
        }
    });

    updateSelectedAPIs();
    checkAdultAPIsSelected();
}

// 显示添加自定义API表单
function showAddCustomApiForm() {
    const form = document.getElementById('addCustomApiForm');
    if (form) {
        form.classList.remove('hidden');
    }
}

// 取消添加自定义API - 修改函数来重用恢复按钮逻辑
function cancelAddCustomApi() {
    const form = document.getElementById('addCustomApiForm');
    if (form) {
        form.classList.add('hidden');
        document.getElementById('customApiName').value = '';
        document.getElementById('customApiUrl').value = '';
        document.getElementById('customApiDetail').value = '';
        const isAdultInput = document.getElementById('customApiIsAdult');
        if (isAdultInput) isAdultInput.checked = false;

        // 确保按钮是添加按钮
        restoreAddCustomApiButtons();
    }
}

function duplicateSite(url,except=-1) {
    const address=cmsAddress(url);
    if (!address) {
        showToast('请输入有效的接口地址','warning');
        return true;
    }
    const match=[...Object.values(API_SITES),...customAPIs.filter((_,i)=>i!==except)]
        .find(site=>cmsAddresses(site).includes(address));
    if (match) showToast('已收录该地址或其备用接口 · '+match.name,'warning');
    return !!match;
}

// 添加自定义API
function addCustomApi() {
    const nameInput = document.getElementById('customApiName');
    const urlInput = document.getElementById('customApiUrl');
    const detailInput = document.getElementById('customApiDetail');
    const isAdultInput = document.getElementById('customApiIsAdult');
    const name = nameInput.value.trim();
    let url = urlInput.value.trim();
    const detail = detailInput ? detailInput.value.trim() : '';
    const isAdult = isAdultInput ? isAdultInput.checked : false;
    if (!name || !url) {
        showToast('请输入API名称和链接', 'warning');
        return;
    }
    if (!/^https?:\/\/.+/.test(url)) {
        showToast('API链接格式不正确，需以http://或https://开头', 'warning');
        return;
    }
    if (url.endsWith('/')) {
        url = url.slice(0, -1);
    }
    if (duplicateSite(url)) return;
    customAPIs.push({ name, url, detail, isAdult });
    localStorage.setItem('customAPIs', JSON.stringify(customAPIs));
    const newApiIndex = customAPIs.length - 1;
    selectedAPIs.push('custom_' + newApiIndex);
    localStorage.setItem('selectedAPIs', JSON.stringify(selectedAPIs));

    // 重新渲染自定义API列表
    renderCustomAPIsList();
    updateSelectedApiCount();
    checkAdultAPIsSelected();
    nameInput.value = '';
    urlInput.value = '';
    if (detailInput) detailInput.value = '';
    if (isAdultInput) isAdultInput.checked = false;
    document.getElementById('addCustomApiForm').classList.add('hidden');
    showToast('已添加自定义API: ' + name, 'success');
}

// 移除自定义API
function removeCustomApi(index) {
    if (index < 0 || index >= customAPIs.length) return;

    const apiName = customAPIs[index].name;

    // 从列表中移除API
    customAPIs.splice(index, 1);
    // 自定义源按顺序编号，删除一项时检测记录也要跟随原站点移动。
    TVSettings.removeCustom(index,customAPIs.length);
    localStorage.setItem('customAPIs', JSON.stringify(customAPIs));

    // 从选中列表中移除此API
    const customApiId = 'custom_' + index;
    selectedAPIs = selectedAPIs.filter(id => id !== customApiId);

    // 更新大于此索引的自定义API索引
    selectedAPIs = selectedAPIs.map(id => {
        if (id.startsWith('custom_')) {
            const currentIndex = parseInt(id.replace('custom_', ''));
            if (currentIndex > index) {
                return 'custom_' + (currentIndex - 1);
            }
        }
        return id;
    });

    localStorage.setItem('selectedAPIs', JSON.stringify(selectedAPIs));

    // 重新渲染自定义API列表
    renderCustomAPIsList();

    // 更新选中的API数量
    updateSelectedApiCount();

    // 重新检查成人API选中状态
    checkAdultAPIsSelected();

    showToast('已移除自定义API: ' + apiName, 'info');
}

function toggleSettings(e) {
    const settingsPanel = document.getElementById('settingsPanel');
    if (!settingsPanel) return;

    if (settingsPanel.classList.contains('show')) {
        settingsPanel.classList.remove('show');
    } else {
        settingsPanel.classList.add('show');
    }

    if (e) {
        e.preventDefault();
        e.stopPropagation();
    }
}

// 设置事件监听器
function setupEventListeners() {
    document.getElementById('searchBack').onclick = () => {
        // 只有站内发起的搜索才后退。直接打开分享链接时留在本站。
        if (typeof history.state?.previousSearch === 'string') history.back();
        else resetSearchArea('replace');
    };
    window.addEventListener('popstate', restoreSearchPage);
    document.getElementById('refreshSearch').onclick=()=>{
        if (!displayedQuery) return;
        document.getElementById('searchInput').value=displayedQuery;
        toggleClearButton();
        search({refresh:true});
    };

    // 回车搜索
    document.getElementById('searchInput').addEventListener('keypress', function (e) {
        if (e.key === 'Enter' && !e.isComposing) {
            search();
        }
    });

    // 点击外部关闭设置面板和历史记录面板
    document.addEventListener('click', function (e) {
        // 关闭设置面板
        const settingsPanel = document.querySelector('#settingsPanel.show');
        const settingsButton = document.querySelector('#settingsPanel .close-btn');

        if (settingsPanel && settingsButton &&
            !settingsPanel.contains(e.target) &&
            !settingsButton.contains(e.target)) {
            settingsPanel.classList.remove('show');
        }

        // 关闭历史记录面板
        const historyPanel = document.querySelector('#historyPanel.show');
        const historyButton = document.querySelector('#historyPanel .close-btn');

        if (historyPanel && historyButton &&
            !historyPanel.contains(e.target) &&
            !historyButton.contains(e.target)) {
            historyPanel.classList.remove('show');
        }
    });

    // 黄色内容过滤开关事件绑定
    const yellowFilterToggle = document.getElementById('yellowFilterToggle');
    if (yellowFilterToggle) {
        yellowFilterToggle.addEventListener('change', function (e) {
            localStorage.setItem('yellowFilterEnabled', e.target.checked);

            // 控制黄色内容接口的显示状态
            const adultdiv = document.getElementById('adultdiv');
            if (adultdiv) {
                if (e.target.checked === true) {
                    adultdiv.style.display = 'none';
                } else if (e.target.checked === false) {
                    adultdiv.style.display = ''
                }
            } else {
                // 添加成人API列表
                addAdultAPI();
            }
        });
    }

    // 广告过滤开关事件绑定
    const adFilterToggle = document.getElementById('adFilterToggle');
    if (adFilterToggle) {
        adFilterToggle.addEventListener('change', function (e) {
            localStorage.setItem(PLAYER_CONFIG.adFilteringStorage, e.target.checked);
        });
    }
}

let activeSearch = null;
let displayedQuery = '';
const recentResults = new Map();

function searchQueryFromUrl() {
    if (location.pathname.startsWith('/s=')) {
        try { return decodeURIComponent(location.pathname.slice(3)).trim(); }
        catch { return ''; }
    }
    return new URLSearchParams(location.search).get('s')?.trim() || '';
}

function restoreSearchPage() {
    const query = searchQueryFromUrl();
    // 只切换片库、直播等散列地址时，不重新触发搜索。
    if (query === displayedQuery || !localStorage.getItem('hasSeenDisclaimer') ||
        !window.isPasswordVerified() || window.isPasswordRequired()) return;
    document.querySelectorAll('dialog.feature-dialog[open]').forEach(dialog => dialog.close());
    closeModal();
    hideLoading();
    if (!query) return resetSearchArea('restore');
    document.getElementById('searchInput').value = query;
    return search({restoring:true});
}

function resetSearchArea(mode = 'push') {
    if (mode === 'replace') history.replaceState({}, '', '/');
    else if (mode === 'push' && displayedQuery) history.pushState({}, '', '/');
    displayedQuery = '';
    activeSearch?.abort();
    activeSearch = null;
    document.getElementById('results').replaceChildren();
    document.getElementById('searchProgress').textContent = '';
    document.getElementById('searchResultsCount').textContent = '0';
    document.getElementById('moreResults').hidden = true;
    document.getElementById('searchInput').value = '';
    document.getElementById('resultsArea').classList.add('hidden');
    const footer = document.querySelector('.footer');
    if (footer) footer.style.position = '';
    if (typeof updateDoubanVisibility === 'function') updateDoubanVisibility();
    if (mode !== 'restore') window.scrollTo(0, 0);
    if (window.SiteNavigation?.keyboard()) document.getElementById('searchInput').focus({preventScroll:true});
    document.title = 'LibreTV - 免费在线视频搜索与观看平台';
}

// 恢复历史记录不创建新记录，也不调整最近搜索的顺序。
async function search({restoring = false,refresh = false} = {}) {
    // 强化的密码保护校验 - 防止绕过
    try {
        if (window.ensurePasswordProtection) {
            window.ensurePasswordProtection();
        } else {
            // 兼容性检查
            if (window.isPasswordProtected && window.isPasswordVerified) {
                if (window.isPasswordProtected() && !window.isPasswordVerified()) {
                    showPasswordModal && showPasswordModal();
                    return;
                }
            }
        }
    } catch (error) {
        console.warn('Password protection check failed:', error.message);
        return;
    }
    const query = document.getElementById('searchInput').value.trim();

    if (!query) {
        showToast('请输入搜索内容', 'info');
        return;
    }

    if (!restoring && selectedAPIs.length === 0) {
        showToast('请至少选择一个API源', 'warning');
        return;
    }

    // 在更换列表和滚动到顶部之前入栈，让浏览器保存上一页的位置。
    const path = '/s=' + encodeURIComponent(query);
    if (!restoring && query !== searchQueryFromUrl()) {
        history.pushState({search:query, previousSearch:displayedQuery}, '', path);
    } else if (location.pathname !== path || new URLSearchParams(location.search).has('s')) {
        history.replaceState({...history.state, search:query}, '', path);
    }
    displayedQuery = query;
    const back = document.getElementById('searchBack');
    const previous = history.state?.previousSearch;
    back.querySelector('span').textContent = previous ? '返回上一步' : '返回首页';
    back.title = previous ? '返回搜索“' + previous + '”' : '返回首页';
    document.title = '搜索 ' + query + ' - LibreTV';

    const sources = TVSettings.active(selectedAPIs);
    const groups = new Map();
    const merge = localStorage.getItem('mergeTitles') !== 'false';
    const filter = localStorage.getItem('yellowFilterEnabled') === 'true';
    // 连按确定不打断正在返回的结果。更换关键词或选源时仍立即取消旧查询。
    const key = JSON.stringify([query, sources, customAPIs, merge, filter, TVSettings.pages()]);
    if (activeSearch?.pending && activeSearch.key===key && !restoring && !refresh) return;
    activeSearch?.abort();
    const request = new AbortController();
    activeSearch = request;
    request.key=key;
    request.pending=true;
    const previousResults=restoring && recentResults.get(key);
    const cached=previousResults && Date.now()-previousResults.at<120000 ? previousResults : null;
    const results = cached ? cached.results : [];
    const cards = new Map();
    const seenHits = new Map();
    const pageSize = 36;
    let limit = cached ? cached.limit : pageSize;
    let completed = cached ? sources.length : 0;
    let timer = null;
    let dirty = Boolean(cached);
    let waitingForHits=false;
    const grid = document.getElementById('results');
    const more = document.getElementById('moreResults');
    const count = document.getElementById('searchResultsCount');
    const progress = document.getElementById('searchProgress');
    const banned = ['伦理片', '福利', '里番动漫', '门事件', '萝莉少女', '制服诱惑', '国产传媒', 'cosplay', '黑丝诱惑', '无码', '日本无码', '有码', '日本有码', 'SWAG', '网红主播', '色情片', '同性片', '福利视频', '福利片'];
    let focusResults=window.SiteNavigation?.keyboard() && !restoring;
    document.activeElement?.blur();
    if (!restoring) window.scrollTo(0, 0);
    document.getElementById('resultsArea').classList.remove('hidden');
    document.getElementById('doubanArea').classList.add('hidden');
    grid.replaceChildren();
    count.textContent = '0';
    more.hidden = true;
    const refreshButton=document.getElementById('refreshSearch');
    refreshButton.disabled=true;
    if (!restoring && !refresh) saveSearchHistory(query);

    function render() {
        clearTimeout(timer);
        timer = null;
        if (request.signal.aborted) return;
        const done = completed === sources.length;
        progress.textContent = done ? '“' + query + '”' : '搜索中 · ' + completed + '/' + sources.length + ' 个源';
        if (dirty) {
            const focused=document.activeElement;
            const keep=focused && focused.parentElement===grid;
            results.sort(compareSearchResults);
            if (keep && results.length>limit) {
                const offset=results.findIndex(item=>cards.get(item)===focused);
                if (offset>=limit) limit=Math.ceil((offset+1)/pageSize)*pageSize;
            }
            dirty = false;
            count.textContent = results.length;
            more.hidden = results.length <= limit;
            // 重用已经加载的封面，避免慢源每次返回都重建整个网格。
            results.slice(0, limit).forEach((item, i) => {
                const first=!cards.has(item);
                if (first) cards.set(item, createSearchCard(item));
                const card = cards.get(item);
                card.refreshInfo?.();
                if (grid.children[i] !== card) grid.insertBefore(card, grid.children[i] || null);
                if (first && i<12 && card.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
                    card.animate([{opacity:0,transform:'translateY(5px)'},{opacity:1,transform:'none'}],
                        {duration:195,delay:Math.min(i,4)*22,easing:'ease-out',fill:'backwards'});
                }
            });
            while (grid.childElementCount > Math.min(limit,results.length)) grid.lastElementChild.remove();
            if (keep && focused.isConnected && document.activeElement!==focused) focused.focus({preventScroll:true});
            if (focusResults && grid.firstElementChild) {
                focusResults=false;
                if (document.activeElement===document.body && window.SiteNavigation.keyboard())
                    grid.firstElementChild.focus();
            }
        }
        if (done && !results.length) {
            grid.innerHTML = '<div class="col-span-full text-center py-16 text-gray-400">没有找到匹配的结果，请尝试其他关键词或更换数据源</div>';
        }
    }

    function scheduleRender() {
        // 首批命中尽快显示，之后合并多站返回，避免每批都重排。
        if (!grid.childElementCount && dirty) {
            if (waitingForHits) {clearTimeout(timer);timer=null;}
            waitingForHits=false;
            if (!timer) timer=setTimeout(render,0);
        } else if (!timer) {
            waitingForHits=!grid.childElementCount;
            timer=setTimeout(render,waitingForHits?75:150);
        }
    }

    function onPage(items) {
        if (request.signal.aborted) return;
        let regroup=false;
        for (const item of items) {
            if (filter && banned.some(word => String(item.type_name || '').includes(word))) continue;
            const identity = JSON.stringify([item.source_code,String(item.vod_id)]);
            const previous = seenHits.get(identity);
            if (previous) {
                // 较晚返回的在线详情补齐索引缺少的封面和集数，不重复显示同一线路。
                if (previous.item.indexed && !item.indexed) {
                    // 编号可能被复用。更正年份、片名或分类后不能留在原来的线路组中。
                    if (searchGroupKey(previous.item)!==searchGroupKey(item)) {
                        previous.item=item;
                        regroup=true;
                        continue;
                    }
                    const {row}=previous;
                    Object.assign(previous.item,item,{indexed:false});
                    if (row.alternatives[0]===previous.item) Object.assign(row,item,{indexed:false});
                    if (!row.vod_pic && item.vod_pic) row.vod_pic=item.vod_pic;
                    cards.get(row)?.refreshInfo(true);
                    dirty=true;
                }
                continue;
            }
            const row=addSearchHit(groups, results, item, merge);
            seenHits.set(identity,{row,item});
            dirty = true;
        }
        if (regroup) {
            groups.clear();
            cards.clear();
            results.length=0;
            for (const entry of seenHits.values()) entry.row=addSearchHit(groups,results,entry.item,merge);
            dirty=true;
        }
        scheduleRender();
    }

    more.onclick = () => {
        limit += pageSize;
        const snapshot = recentResults.get(key);
        if (snapshot) snapshot.limit = limit;
        dirty = true;
        render();
    };
    request.signal.addEventListener('abort', () => {
        clearTimeout(timer);
        more.onclick = null;
        cards.clear();
    }, { once: true });

    render();
    if (!sources.length) {
        request.pending=false;
        refreshButton.disabled=false;
        grid.textContent = selectedAPIs.length ? '当前数据源均在暂停期，可在设置中恢复。' : '请在设置中选择数据源。';
        return;
    }
    if (!cached) {
        recentResults.delete(key);
        // 目录源共享下方的片库查询，不向不支持搜索的接口发送关键词。
        const sites=sources.filter(id=>!API_SITES[id]?.indexOnly);
        const online = [searchSites(sites,request.signal,async id => {
            await searchByAPIAndKeyWord(id, query, { signal: request.signal, onPage, refresh });
            completed++;
            if (!request.signal.aborted) scheduleRender();
        })];
        if (typeof OpenCatalog !== 'undefined') {
            const indexed=sources.length-sites.length;
            online.push(OpenCatalog.lookup(sources,query).then(onPage).catch(()=>{}).finally(()=>{
                completed+=indexed;
                if (!request.signal.aborted) scheduleRender();
            }));
        }
        await Promise.all(online);
        if (request.signal.aborted) return;
        render();
    }
    request.pending=false;
    if (!request.signal.aborted) refreshButton.disabled=false;
    if (!request.signal.aborted && results.length) {
        const total = results.reduce((n, film) => n + film.alternatives.length, 0);
        if (total > results.length) progress.textContent += ' · ' + total + ' 条线路';
        if (total <= 500) {
            recentResults.set(key, {results, limit, at:Date.now()});
            if (recentResults.size > 4) recentResults.delete(recentResults.keys().next().value);
        }
    }
}

function createSearchCard(item) {
    const {element}=Library;
    const card=element('article',undefined,'film-result');
    const copy=element('div',undefined,'result-copy');
    const name=element('h3');
    const summary=element('p');
    const badge=element('span',undefined,'source-count');
    const label=element('small');
    copy.append(name,summary,label,badge);
    card.append(copy);
    let lastCount=0;
    card.refreshInfo=(force=false)=>{
        const options=item.alternatives||[item];
        if (!force && options.length===lastCount) return;
        lastCount=options.length;
        const kind=mediaKind(item);
        const year=item.vod_year!=='0' ? item.vod_year : '';
        const type=kind==='短剧' || item.type_name==='4K电影' || (kind==='剧集' && !/剧$/.test(item.type_name))
            ? kind : item.type_name;
        const remark=listingRemarks(item);
        const meta=[year,type,item.vod_area,/^(?:更新)?(?:HD|高清|超清|正片)$/i.test(remark)?'':remark,item.searchRank===SEARCH_RANK.ALIAS?'别名匹配':''];
        name.textContent=name.title=item.vod_name;
        summary.textContent=[...new Set(meta.filter(Boolean))].join(' · ');
        if (item.api_url) card.dataset.apiUrl=item.api_url;
        const tags=getQualityTags(item).filter(tag=>tag!=='4K');
        const measured=SourceTrial.measured(item);
        const declared=options.some(v=>getQualityTags(v).includes('4K'));
        label.classList.toggle('verified',!!measured);
        label.textContent=measured ? '试播 '+formatVideoResolution(measured.width,measured.height) :
            [...tags,declared?'源标 4K':''].filter(Boolean).join(' · ');
        label.hidden=!label.textContent;
        badge.textContent=(lastCount>1?lastCount+' 条线路':item.source_name)+' ›';
        const image=/^https?:\/\//i.test(item.vod_pic) ? item.vod_pic : window.HomeFilms?.cover(item);
        if (image && !card.querySelector('img')) {
            const poster=element('img');
            poster.referrerPolicy='no-referrer';
            poster.loading='lazy';
            poster.alt='';
            poster.decoding='async';
            card.prepend(poster);
            Library.cover(poster,image);
        }
    };
    card.refreshInfo();
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.onkeydown = event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); card.click(); }
    };
    card.onclick = () => item.alternatives?.length>1 || (item.alternatives?.length && getQualityTags(item).includes('4K'))
        ? showSourceChoices(item,null,()=>card.refreshInfo(true))
        : showDetails(String(item.vod_id).replace(/[^\w.-]/g, ''), item.vod_name, item.source_code, item);
    return card;
}

// 切换清空按钮的显示状态
function toggleClearButton() {
    const searchInput = document.getElementById('searchInput');
    const clearButton = document.getElementById('clearSearchInput');
    if (searchInput.value !== '') {
        clearButton.classList.remove('hidden');
    } else {
        clearButton.classList.add('hidden');
    }
}

// 清空搜索框内容
function clearSearchInput() {
    const searchInput = document.getElementById('searchInput');
    searchInput.value = '';
    const clearButton = document.getElementById('clearSearchInput');
    clearButton.classList.add('hidden');
}

// 劫持搜索框的value属性以检测外部修改
function hookInput() {
    const input = document.getElementById('searchInput');
    const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');

    // 重写 value 属性的 getter 和 setter
    Object.defineProperty(input, 'value', {
        get: function () {
            // 确保读取时返回字符串（即使原始值为 undefined/null）
            const originalValue = descriptor.get.call(this);
            return originalValue != null ? String(originalValue) : '';
        },
        set: function (value) {
            // 显式将值转换为字符串后写入
            const strValue = String(value);
            descriptor.set.call(this, strValue);
            this.dispatchEvent(new Event('input', { bubbles: true }));
        }
    });

    // 初始化输入框值为空字符串（避免初始值为 undefined）
    input.value = '';
}
document.addEventListener('DOMContentLoaded', hookInput);

// 显示详情 - 修改为支持自定义API
async function showDetails(id, vod_name, sourceCode, item = {}, previewData, catalog) {
    // 密码保护校验
    if (window.isPasswordProtected && window.isPasswordVerified) {
        if (window.isPasswordProtected() && !window.isPasswordVerified()) {
            showPasswordModal && showPasswordModal();
            return;
        }
    }
    if (!id) {
        showToast('视频ID无效', 'error');
        return;
    }
    const originatingSearch = activeSearch;
    const film={...item,alternatives:item.alternatives || [item]};
    const preview=PlaybackRecovery.preview(film);
    const canExpand=film.alternatives.length===1 &&
        PlaybackRecovery.unused(preview,film.alternatives,TVSettings.active(selectedAPIs)).length>0;
    const automatic=localStorage.getItem('autoTestSources')!=='false' &&
        localStorage.getItem('autoSwitchSource')!=='false' && !navigator.connection?.saveData;
    const alternatives=(exclude=[])=>showSourceChoices(film,catalog,null,{findNow:canExpand,exclude});
    showLoading();
    try {
        let data = previewData;
        if (!data) {
            // 构建API参数
            let apiParams = '';

            // 处理自定义API源
            if (sourceCode.startsWith('custom_')) {
                const customIndex = sourceCode.replace('custom_', '');
                const customApi = getCustomApiInfo(customIndex);
                if (!customApi) {
                    showToast('自定义API配置无效', 'error');
                    hideLoading();
                    return;
                }
                // 传递 detail 字段
                if (customApi.detail) {
                    apiParams = '&customApi=' + encodeURIComponent(customApi.url) + '&customDetail=' + encodeURIComponent(customApi.detail) + '&source=custom';
                } else {
                    apiParams = '&customApi=' + encodeURIComponent(customApi.url) + '&source=custom';
                }
            } else {
                // 内置API
                apiParams = '&source=' + sourceCode;
            }

            // Add a timestamp to prevent caching
            const timestamp = new Date().getTime();
            const cacheBuster = `&_t=${timestamp}`;
            const response = await fetch(`/api/detail?id=${encodeURIComponent(id)}${apiParams}${cacheBuster}`);

            data = await response.json();
        }

        if (originatingSearch !== activeSearch || (catalog && !catalog.open)) return;
        const kind=mediaKind({type_name:data.videoInfo?.type,source_code:sourceCode,vod_remarks:data.videoInfo?.remarks});
        const expectedKind=item.indexed && item.kind || mediaKind(item);
        const verifyListing=item.vod_id && data.videoInfo?.title && !API_SITES[sourceCode]?.qualitySource &&
            expectedKind!=='解说预告';
        if ((item.indexed || preview || verifyListing) && data.episodes?.length &&
            (!SourceQuality.matches({title:vod_name,year:item.vod_year},item,data.videoInfo || {}) ||
                (kind!=='其他' && expectedKind!=='其他' && kind!==expectedKind))) {
            showToast('片源资料已变更，请选择其他线路。','warning');
            data={episodes:[]};
        }
        if (!data.episodes?.length && automatic && (canExpand || film.alternatives.length>1)) {
            return alternatives();
        }
        const modal = document.getElementById('modal');
        if (data.episodes?.length) FilmInfo.save(sourceCode, id, data.videoInfo, item);
        if (data.videoInfo) {
            if (data.videoInfo.type==='4K电影') data.videoInfo.type='电影';
            if (/^(?:更新|更新至)?4K$/i.test(data.videoInfo.remarks)) data.videoInfo.remarks='源标 4K';
            for (const key of ['source_name', 'type', 'year', 'area', 'director', 'actor', 'remarks']) {
                data.videoInfo[key] = escapeSearchHtmlAttribute(data.videoInfo[key]);
            }
        }
        const modalTitle = document.getElementById('modalTitle');
        const modalContent = document.getElementById('modalContent');

        // 显示来源信息
        const sourceName = data.videoInfo && data.videoInfo.source_name ?
            ` <span class="text-sm font-normal text-gray-400">(${data.videoInfo.source_name})</span>` : '';

        // 不对标题进行截断处理，允许完整显示
        modalTitle.innerHTML = `<span class="break-words">${escapeSearchHtmlAttribute(vod_name || '未知视频')}</span>${sourceName}`;
        currentVideoTitle = vod_name || '未知视频';

        if (data.episodes && data.episodes.length > 0) {
            // 构建详情信息HTML
            let detailInfoHtml = '';
            if (data.videoInfo) {
                // Prepare description text, strip HTML and trim whitespace
                const descriptionText = data.videoInfo.desc ? escapeSearchHtmlAttribute(String(data.videoInfo.desc).replace(/<[^>]+>/g, '').trim()) : '';

                // Check if there's any actual grid content
                const hasGridContent = data.videoInfo.type || data.videoInfo.year || data.videoInfo.area || data.videoInfo.director || data.videoInfo.actor || data.videoInfo.remarks;

                if (hasGridContent || descriptionText) { // Only build if there's something to show
                    detailInfoHtml = `
                <div class="modal-detail-info">
                    ${hasGridContent ? `
                    <div class="detail-grid">
                        ${data.videoInfo.type ? `<div class="detail-item"><span class="detail-label">类型:</span> <span class="detail-value">${data.videoInfo.type}</span></div>` : ''}
                        ${data.videoInfo.year ? `<div class="detail-item"><span class="detail-label">年份:</span> <span class="detail-value">${data.videoInfo.year}</span></div>` : ''}
                        ${data.videoInfo.area ? `<div class="detail-item"><span class="detail-label">地区:</span> <span class="detail-value">${data.videoInfo.area}</span></div>` : ''}
                        ${data.videoInfo.director ? `<div class="detail-item"><span class="detail-label">导演:</span> <span class="detail-value">${data.videoInfo.director}</span></div>` : ''}
                        ${data.videoInfo.actor ? `<div class="detail-item"><span class="detail-label">主演:</span> <span class="detail-value">${data.videoInfo.actor}</span></div>` : ''}
                        ${data.videoInfo.remarks ? `<div class="detail-item"><span class="detail-label">备注:</span> <span class="detail-value">${data.videoInfo.remarks}</span></div>` : ''}
                    </div>` : ''}
                    ${descriptionText ? `
                    <div class="detail-desc">
                        <p class="detail-label">简介:</p>
                        <p class="detail-desc-content">${descriptionText}</p>
                    </div>` : ''}
                </div>
                `;
                }
            }

            currentEpisodes = data.episodes;
            currentEpisodeIndex = 0;

            if (API_SITES[sourceCode]?.qualitySource && currentEpisodes.length === 1) {
                modalContent.innerHTML = detailInfoHtml;
                const actions = Library.element('div', undefined, 'version-actions');
                const play = Library.button(data.playLabel || '站内播放',
                    () => playVideo(data.episodes[0], vod_name, sourceCode, 0, id));
                play.className = 'action-primary';
                actions.append(play);
                modalContent.append(actions);
            } else modalContent.innerHTML = `
                ${detailInfoHtml}
                <div class="flex flex-wrap items-center justify-between mb-4 gap-2">
                    <div class="flex items-center gap-2">
                        <button onclick="toggleEpisodeOrder('${sourceCode}', '${id}')" 
                                class="px-3 py-1.5 bg-[#333] hover:bg-[#444] border border-[#444] rounded text-sm transition-colors flex items-center gap-1">
                            <svg class="w-4 h-4 transform ${episodesReversed ? 'rotate-180' : ''}" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 14l-7 7m0 0l-7-7m7 7V3"></path>
                            </svg>
                            <span>${episodesReversed ? '正序排列' : '倒序排列'}</span>
                        </button>
                        <span class="text-gray-400 text-sm">共 ${data.episodes.length} 集</span>
                    </div>
                    <button onclick="copyLinks()" class="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-sm transition-colors">
                        复制链接
                    </button>
                </div>
                <div id="episodesGrid" class="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2">
                    ${renderEpisodes(vod_name, sourceCode, id)}
                </div>
            `;
        } else {
            modalContent.innerHTML = `
                <div class="text-center py-8">
                    <div class="text-red-400 mb-2">❌ 未找到播放资源</div>
                    <div class="text-gray-500 text-sm">该视频可能暂时无法播放，请尝试其他视频</div>
                </div>
            `;
        }

        if (canExpand || film.alternatives.length>1 || data.videoInfo?.multipleLines ||
            (item.vod_year && !API_SITES[sourceCode]?.qualitySource)) {
            const actions=Library.element('div',undefined,'version-actions');
            actions.append(Library.button('全部线路',()=>showSourceChoices(film,null,null,{allLines:true})));
            const grid=modalContent.querySelector('#episodesGrid');
            if (grid) grid.before(actions);
            else modalContent.append(actions);
        }
        modal.classList.remove('hidden');
        if (!modal.open) {
            // 与原生弹窗的显示顺序一致，让遥控器和 Esc 总能回到上一层。
            document.body.append(modal);
            modal.showModal();
        }
    } catch (error) {
        if (originatingSearch !== activeSearch || (catalog && !catalog.open)) return;
        if (canExpand || film.alternatives.length>1) return showSourceChoices(film,catalog,null,{findNow:automatic && canExpand});
        console.error('获取详情错误:', error);
        showToast('获取详情失败，请稍后重试', 'error');
    } finally {
        if (originatingSearch === activeSearch) hideLoading();
    }
}

// 直接进入播放页，保留当前搜索地址。
function playVideo(url, vod_name, sourceCode, episodeIndex = 0, vodId = '') {
    // 密码保护校验
    if (window.isPasswordProtected && window.isPasswordVerified) {
        if (window.isPasswordProtected() && !window.isPasswordVerified()) {
            showPasswordModal && showPasswordModal();
            return;
        }
    }

    // 获取当前路径作为返回页面
    const currentPath = window.location.href;

    const params = new URLSearchParams({
        id: vodId || '',
        source: sourceCode || '',
        url,
        index: episodeIndex,
        title: vod_name || '',
        returnUrl: encodeURIComponent(currentPath)
    });

    // 保存当前状态到localStorage
    try {
        localStorage.setItem('currentVideoTitle', vod_name || '未知视频');
        localStorage.setItem('currentEpisodes', JSON.stringify(currentEpisodes));
        localStorage.setItem('currentEpisodeIndex', episodeIndex);
        localStorage.setItem('currentSourceCode', sourceCode || '');
        localStorage.setItem('lastPlayTime', Date.now());
        localStorage.setItem('lastSearchPage', currentPath);
        localStorage.setItem('lastPageUrl', currentPath);  // 确保保存返回页面URL
    } catch (e) {
        console.error('保存播放状态失败:', e);
    }

    // 在当前标签页中打开播放页面
    window.location.href = 'player.html?' + params;
}

// 弹出播放器页面
function showVideoPlayer(url) {
    // 在打开播放器前，隐藏详情弹窗
    const detailModal = document.getElementById('modal');
    if (detailModal) {
        closeModal();
    }
    // 临时隐藏搜索结果和豆瓣区域，防止高度超出播放器而出现滚动条
    document.getElementById('resultsArea').classList.add('hidden');
    document.getElementById('doubanArea').classList.add('hidden');
    // 在框架中打开播放页面
    videoPlayerFrame = document.createElement('iframe');
    videoPlayerFrame.id = 'VideoPlayerFrame';
    videoPlayerFrame.className = 'fixed w-full h-screen z-40';
    videoPlayerFrame.src = url;
    document.body.appendChild(videoPlayerFrame);
    // 将焦点移入iframe
    videoPlayerFrame.focus();
}

// 关闭播放器页面
function closeVideoPlayer(home = false) {
    videoPlayerFrame = document.getElementById('VideoPlayerFrame');
    if (videoPlayerFrame) {
        videoPlayerFrame.remove();
        // 恢复搜索结果显示
        document.getElementById('resultsArea').classList.remove('hidden');
        // 关闭播放器时也隐藏详情弹窗
        const detailModal = document.getElementById('modal');
        if (detailModal) {
            closeModal();
        }
        // 如果启用豆瓣区域则显示豆瓣区域
        if (localStorage.getItem('doubanEnabled') === 'true') {
            document.getElementById('doubanArea').classList.remove('hidden');
        }
    }
    if (home) {
        // 刷新主页
        window.location.href = '/'
    }
}

// 播放上一集
function playPreviousEpisode(sourceCode) {
    if (currentEpisodeIndex > 0) {
        const prevIndex = currentEpisodeIndex - 1;
        const prevUrl = currentEpisodes[prevIndex];
        playVideo(prevUrl, currentVideoTitle, sourceCode, prevIndex);
    }
}

// 播放下一集
function playNextEpisode(sourceCode) {
    if (currentEpisodeIndex < currentEpisodes.length - 1) {
        const nextIndex = currentEpisodeIndex + 1;
        const nextUrl = currentEpisodes[nextIndex];
        playVideo(nextUrl, currentVideoTitle, sourceCode, nextIndex);
    }
}

// 处理播放器加载错误
function handlePlayerError() {
    hideLoading();
    showToast('视频播放加载失败，请尝试其他视频源', 'error');
}

// 辅助函数用于渲染剧集按钮（使用当前的排序状态）
function renderEpisodes(vodName, sourceCode, vodId) {
    const meta=FilmInfo.load(sourceCode,vodId);
    const episodes = episodesReversed ? [...currentEpisodes].reverse() : currentEpisodes;
    return episodes.map((episode, index) => {
        // 根据倒序状态计算真实的剧集索引
        const realIndex = episodesReversed ? currentEpisodes.length - 1 - index : index;
        return `
            <button id="episode-${realIndex}" onclick="playVideo(currentEpisodes[${realIndex}], currentVideoTitle, '${sourceCode}', ${realIndex}, '${vodId}')"
                    class="px-4 py-2 bg-[#222] hover:bg-[#333] border border-[#333] rounded-lg transition-colors text-center episode-btn">
                ${FilmInfo.episodeLabel(meta,realIndex)}
            </button>
        `;
    }).join('');
}

// 复制视频链接到剪贴板
function copyLinks() {
    const episodes = episodesReversed ? [...currentEpisodes].reverse() : currentEpisodes;
    const linkList = episodes.join('\r\n');
    navigator.clipboard.writeText(linkList).then(() => {
        showToast('播放链接已复制', 'success');
    }).catch(err => {
        showToast('复制失败，请检查浏览器权限', 'error');
    });
}

// 切换排序状态的函数
function toggleEpisodeOrder(sourceCode, vodId) {
    episodesReversed = !episodesReversed;
    // 重新渲染剧集区域，使用 currentVideoTitle 作为视频标题
    const episodesGrid = document.getElementById('episodesGrid');
    if (episodesGrid) {
        episodesGrid.innerHTML = renderEpisodes(currentVideoTitle, sourceCode, vodId);
    }

    // 更新按钮文本和箭头方向
    const toggleBtn = document.querySelector(`button[onclick="toggleEpisodeOrder('${sourceCode}', '${vodId}')"]`);
    if (toggleBtn) {
        toggleBtn.querySelector('span').textContent = episodesReversed ? '正序排列' : '倒序排列';
        const arrowIcon = toggleBtn.querySelector('svg');
        if (arrowIcon) {
            arrowIcon.style.transform = episodesReversed ? 'rotate(180deg)' : 'rotate(0deg)';
        }
    }
}

// 从URL导入配置
async function importConfigFromUrl() {
    // 创建模态框元素
    let modal = document.getElementById('importUrlModal');
    if (modal) {
        document.body.removeChild(modal);
    }

    modal = document.createElement('div');
    modal.id = 'importUrlModal';
    modal.className = 'fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-40';

    modal.innerHTML = `
        <div class="bg-[#191919] rounded-lg p-6 max-w-md w-full max-h-[90vh] overflow-y-auto relative">
            <button id="closeUrlModal" class="absolute top-4 right-4 text-gray-400 hover:text-white text-xl">&times;</button>
            
            <h3 class="text-xl font-bold mb-4">从URL导入配置</h3>
            
            <div class="mb-4">
                <input type="text" id="configUrl" placeholder="输入配置文件URL" 
                       class="w-full px-3 py-2 bg-[#222] border border-[#333] rounded-lg text-white focus:outline-none focus:ring-1 focus:ring-blue-500">
            </div>
            
            <div class="flex justify-end space-x-2">
                <button id="confirmUrlImport" class="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded">导入</button>
                <button id="cancelUrlImport" class="bg-[#444] hover:bg-[#555] text-white px-4 py-2 rounded">取消</button>
            </div>
        </div>`;

    document.body.appendChild(modal);

    // 关闭按钮事件
    document.getElementById('closeUrlModal').addEventListener('click', () => {
        document.body.removeChild(modal);
    });

    // 取消按钮事件
    document.getElementById('cancelUrlImport').addEventListener('click', () => {
        document.body.removeChild(modal);
    });

    // 确认导入按钮事件
    document.getElementById('confirmUrlImport').addEventListener('click', async () => {
        const url = document.getElementById('configUrl').value.trim();
        if (!url) {
            showToast('请输入配置文件URL', 'warning');
            return;
        }

        // 验证URL格式
        try {
            const urlObj = new URL(url);
            if (urlObj.protocol !== 'http:' && urlObj.protocol !== 'https:') {
                showToast('URL必须以http://或https://开头', 'warning');
                return;
            }
        } catch (e) {
            showToast('URL格式不正确', 'warning');
            return;
        }

        showLoading('正在从URL导入配置...');

        try {
            // 获取配置文件 - 直接请求URL
            const response = await fetch(url, {
                mode: 'cors',
                headers: {
                    'Accept': 'application/json'
                }
            });
            if (!response.ok) throw '获取配置文件失败';

            // 验证响应内容类型
            const contentType = response.headers.get('content-type');
            if (!contentType || !contentType.includes('application/json')) {
                throw '响应不是有效的JSON格式';
            }

            const config = await response.json();
            if (config.name !== 'LibreTV-Settings') throw '配置文件格式不正确';

            // 验证哈希
            const dataHash = await sha256(JSON.stringify(config.data));
            if (dataHash !== config.hash) throw '配置文件哈希值不匹配';

            // 导入配置
            for (let item in config.data) {
                localStorage.setItem(item, config.data[item]);
            }

            showToast('配置文件导入成功，3 秒后自动刷新本页面。', 'success');
            setTimeout(() => {
                window.location.reload();
            }, 3000);
        } catch (error) {
            const message = typeof error === 'string' ? error : '导入配置失败';
            showToast(`从URL导入配置出错 (${message})`, 'error');
        } finally {
            hideLoading();
            document.body.removeChild(modal);
        }
    });

    // 点击模态框外部关闭
    modal.addEventListener('click', (e) => {
        if (e.target === modal) {
            document.body.removeChild(modal);
        }
    });
}

// 配置文件导入功能
async function importConfig() {
    showImportBox(async (file) => {
        try {
            // 检查文件类型
            if (!(file.type === 'application/json' || file.name.endsWith('.json'))) throw '文件类型不正确';

            // 检查文件大小
            if (file.size > 1024 * 1024 * 10) throw new Error('文件大小超过 10MB');

            // 读取文件内容
            const content = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(reader.result);
                reader.onerror = () => reject('文件读取失败');
                reader.readAsText(file);
            });

            // 解析并验证配置
            const config = JSON.parse(content);
            if (config.name !== 'LibreTV-Settings') throw '配置文件格式不正确';

            // 验证哈希
            const dataHash = await sha256(JSON.stringify(config.data));
            if (dataHash !== config.hash) throw '配置文件哈希值不匹配';

            // 导入配置
            for (let item in config.data) {
                localStorage.setItem(item, config.data[item]);
            }

            showToast('配置文件导入成功，3 秒后自动刷新本页面。', 'success');
            setTimeout(() => {
                window.location.reload();
            }, 3000);
        } catch (error) {
            const message = typeof error === 'string' ? error : '配置文件格式错误';
            showToast(`配置文件读取出错 (${message})`, 'error');
        }
    });
}

// 配置文件导出功能
async function exportConfig() {
    // 存储配置数据
    const config = {};
    const items = {};

    const settingsToExport = [
        'selectedAPIs',
        'customAPIs',
        'yellowFilterEnabled',
        'adFilteringEnabled',
        'doubanEnabled',
        'hasInitializedDefaults', 'homeTheme', 'mergeTitles', 'pauseBadSources',
        'sourceSeconds', 'sourcePages', 'proxyCover', 'loadMorePosters', 'liveFavorites',
        'liveDirectOnly', 'recommendSource', 'skipMarks', 'videoPrefs',
        'userMovieTags', 'userTvTags', 'selectedApiDefaultsVersion'
    ];

    // 导出设置项
    settingsToExport.forEach(key => {
        const value = localStorage.getItem(key);
        if (value !== null) {
            items[key] = value;
        }
    });

    // 导出历史记录
    const viewingHistory = localStorage.getItem('viewingHistory');
    if (viewingHistory) {
        items['viewingHistory'] = viewingHistory;
    }

    const searchHistory = localStorage.getItem(SEARCH_HISTORY_KEY);
    if (searchHistory) {
        items[SEARCH_HISTORY_KEY] = searchHistory;
    }

    const times = Date.now().toString();
    config['name'] = 'LibreTV-Settings';  // 配置文件名，用于校验
    config['time'] = times;               // 配置文件生成时间
    config['cfgVer'] = '1.0.0';           // 配置文件版本
    config['data'] = items;               // 配置文件数据
    config['hash'] = await sha256(JSON.stringify(config['data']));  // 计算数据的哈希值，用于校验

    // 将配置数据保存为 JSON 文件
    saveStringAsFile(JSON.stringify(config), 'LibreTV-Settings_' + times + '.json');
}

// 将字符串保存为文件
function saveStringAsFile(content, fileName) {
    // 创建Blob对象并指定类型
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    // 生成临时URL
    const url = window.URL.createObjectURL(blob);
    // 创建<a>标签并触发下载
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    // 清理临时对象
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
}

// 移除Node.js的require语句，因为这是在浏览器环境中运行的
