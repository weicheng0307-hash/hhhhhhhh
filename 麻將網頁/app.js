// --- Netlify 專用穩定同步設定 (Gun.js) ---
const gun = Gun({
    peers: [
        'https://gun-manhattan.herokuapp.com/gun',
        'https://relay.peer.ooo/gun', // 非常穩定的節點
        'https://common.xyz/gun'
    ]
});

let currentRoom = null;
let isSyncing = false;

// 初始狀態
let state = {
    players: [
        { id: 1, name: "玩家 1", score: 0, trend: 0 },
        { id: 2, name: "玩家 2", score: 0, trend: 0 },
        { id: 3, name: "玩家 3", score: 0, trend: 0 },
        { id: 4, name: "玩家 4", score: 0, trend: 0 }
    ],
    config: { base: 50, rate: 20 },
    history: [],
    lastUpdate: 0
};

const elements = {
    playerNames: document.querySelectorAll('.player-name'),
    playerScores: [1, 2, 3, 4].map(id => document.getElementById(`score${id}`)),
    playerTrends: [1, 2, 3, 4].map(id => document.getElementById(`trend${id}`)),
    baseInput: document.getElementById('baseValue'),
    rateInput: document.getElementById('rateValue'),
    winnerSelect: document.getElementById('winnerSelect'),
    loserSelect: document.getElementById('loserSelect'),
    winType: document.getElementById('winType'),
    taiCount: document.getElementById('taiCount'),
    amountPreview: document.getElementById('amountPreview'),
    recordForm: document.getElementById('recordForm'),
    historyList: document.getElementById('historyList'),
    undoBtn: document.getElementById('undoBtn'),
    resetBtn: document.getElementById('resetAll'),
    roomIdInput: document.getElementById('roomIdInput'),
    joinRoomBtn: document.getElementById('joinRoomBtn'),
    statusDot: document.querySelector('.dot'),
    statusText: document.getElementById('statusText')
};

function init() {
    loadState();
    updateUI(true);
    setupEventListeners();

    const savedRoomId = localStorage.getItem('mahjong_room_id');
    if (savedRoomId) {
        elements.roomIdInput.value = savedRoomId;
        setTimeout(() => joinRoom(true), 500); // 稍微延遲確保 Gun 已啟動
    }
}

function loadState() {
    const saved = localStorage.getItem('mahjong_state');
    if (saved) {
        state = JSON.parse(saved);
        elements.baseInput.value = state.config.base;
        elements.rateInput.value = state.config.rate;
    }
}

function saveAndSync(skipCloud = false) {
    localStorage.setItem('mahjong_state', JSON.stringify(state));
    if (currentRoom && !skipCloud) {
        isSyncing = true;
        state.lastUpdate = Date.now();
        console.log("📤 正在上傳資料...");
        currentRoom.get('content').put(JSON.stringify(state), (ack) => {
            if (ack.err) console.error("❌ 同步出錯:", ack.err);
            else console.log("✅ 資料已同步");
            isSyncing = false;
        });
    }
}

function joinRoom(isAuto = false) {
    const roomId = elements.roomIdInput.value.trim().toUpperCase();
    if (!roomId) return;
    
    if (currentRoom) currentRoom.off();
    localStorage.setItem('mahjong_room_id', roomId);
    
    // 使用新的路徑避免與舊資料衝突
    currentRoom = gun.get('mj-v4-netlify').get(roomId);
    
    elements.statusDot.className = 'dot online';
    elements.statusText.textContent = `連線中: ${roomId}`;

    // 監聽更新
    currentRoom.get('content').on((data) => {
        if (!data) {
            console.log("☁️ 房間目前是空的");
            return;
        }
        try {
            const incomingState = JSON.parse(data);
            if (!isSyncing && incomingState.lastUpdate > state.lastUpdate) {
                console.log("📥 接收到隊友更新！");
                state = incomingState;
                updateUI(true);
            }
        } catch (e) { console.error("資料解析錯誤", e); }
    });

    if (!isAuto) alert(`房間 ${roomId} 已進入！請確保其他設備也輸入同樣房號。`);
}

function updateUI(skipSync = false) {
    state.players.forEach((p, i) => {
        elements.playerScores[i].textContent = p.score;
        elements.playerScores[i].style.color = p.score >= 0 ? '#10b981' : '#ef4444';
        const trendSymbol = p.trend >= 0 ? '+' : '';
        elements.playerTrends[i].textContent = `${trendSymbol}${p.trend}`;
        elements.playerTrends[i].className = `player-trend ${p.trend >= 0 ? 'positive' : 'negative'}`;
        if (document.activeElement !== elements.playerNames[i]) {
            elements.playerNames[i].value = p.name;
        }
        elements.winnerSelect.options[i].textContent = p.name;
        elements.loserSelect.options[i].textContent = p.name;
    });
    renderHistory();
    updatePreview();
    if (!skipSync) saveAndSync();
}

// 其餘邏輯保持不變...
function renderHistory() {
    if (state.history.length === 0) {
        elements.historyList.innerHTML = '<div class="empty-state">尚無紀錄</div>';
        return;
    }
    elements.historyList.innerHTML = state.history.slice().reverse().map(item => `
        <div class="history-item">
            <div class="history-details">
                <span class="type">${item.type === 'self' ? '自摸' : '放槍'}</span>
                <span class="players">${item.winnerName} 贏 ${item.loserName}</span>
            </div>
            <div class="history-amount ${item.amount < 0 ? 'negative' : ''}">
                ${item.amount > 0 ? '+' : ''}${item.amount}
            </div>
        </div>
    `).join('');
}
function calculateAmount() {
    return (parseInt(elements.baseInput.value) || 0) + ((parseInt(elements.taiCount.value) || 0) * (parseInt(elements.rateInput.value) || 0));
}
function updatePreview() {
    const amount = calculateAmount();
    elements.amountPreview.textContent = elements.winType.value === 'self' ? `每人 $${amount} (共 $${amount * 3})` : `$${amount}`;
}
function handleAddRecord(e) {
    e.preventDefault();
    const winnerId = parseInt(elements.winnerSelect.value);
    const loserId = parseInt(elements.loserSelect.value);
    const type = elements.winType.value;
    const amount = calculateAmount();
    if (type === 'discard' && winnerId === loserId) return alert("贏家與輸家不能是同一人！");
    state.players.forEach(p => p.trend = 0);
    const winner = state.players.find(p => p.id === winnerId);
    if (type === 'self') {
        winner.score += (amount * 3); winner.trend = (amount * 3);
        state.players.forEach(p => { if (p.id !== winnerId) { p.score -= amount; p.trend = -amount; } });
        state.history.push({ type: 'self', winnerName: winner.name, loserName: '全家', amount: amount * 3, details: state.players.map(p => ({ id: p.id, change: p.id === winnerId ? amount * 3 : -amount })) });
    } else {
        const loser = state.players.find(p => p.id === loserId);
        winner.score += amount; winner.trend = amount;
        loser.score -= amount; loser.trend = -amount;
        state.history.push({ type: 'discard', winnerName: winner.name, loserName: loser.name, amount: amount, details: [{ id: winnerId, change: amount }, { id: loserId, change: -amount }] });
    }
    updateUI();
    elements.taiCount.value = 0;
}
function handleUndo() {
    if (state.history.length === 0) return;
    const lastAction = state.history.pop();
    lastAction.details.forEach(detail => {
        const player = state.players.find(p => p.id === detail.id);
        if (player) { player.score -= detail.change; player.trend = 0; }
    });
    updateUI();
}
function handleReset() {
    if (confirm("確定要重設所有分數嗎？")) {
        state.players.forEach(p => { p.score = 0; p.trend = 0; });
        state.history = [];
        updateUI();
    }
}
function setupEventListeners() {
    elements.playerNames.forEach((input, i) => {
        input.addEventListener('change', (e) => {
            state.players[i].name = e.target.value;
            updateUI();
        });
    });
    elements.baseInput.addEventListener('input', () => { state.config.base = parseInt(elements.baseInput.value) || 0; updateUI(); });
    elements.rateInput.addEventListener('input', () => { state.config.rate = parseInt(elements.rateInput.value) || 0; updateUI(); });
    elements.winType.addEventListener('change', (e) => {
        elements.loserSelect.disabled = e.target.value === 'self';
        elements.loserSelect.parentElement.style.opacity = e.target.value === 'self' ? '0.5' : '1';
        updatePreview();
    });
    elements.taiCount.addEventListener('input', updatePreview);
    elements.recordForm.addEventListener('submit', handleAddRecord);
    elements.undoBtn.addEventListener('click', handleUndo);
    elements.resetBtn.addEventListener('click', handleReset);
    elements.joinRoomBtn.addEventListener('click', () => joinRoom());
    elements.roomIdInput.addEventListener('keypress', (e) => { if (e.key === 'Enter') joinRoom(); });
    document.getElementById('shareState').addEventListener('click', () => {
        navigator.clipboard.writeText(JSON.stringify(state)).then(() => alert("狀態已複製！"));
    });
}
init();
