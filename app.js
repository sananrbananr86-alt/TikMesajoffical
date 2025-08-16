// TıkMesaj Modern Frontend Application
class TikMesajApp {
  constructor() {
    this.currentUser = null;
    this.currentChat = null;
    this.socket = null;
    this.chats = [];
    this.messages = new Map(); // chatId -> messages array
    
    this.initializeApp();
  }

  async initializeApp() {
    this.showLoading();
    
    // Check for existing token
    const token = localStorage.getItem('tikMesaj_token');
    if (token) {
      try {
        await this.verifyToken(token);
        this.showMainScreen();
      } catch (error) {
        localStorage.removeItem('tikMesaj_token');
        this.showAuthScreen();
      }
    } else {
      this.showAuthScreen();
    }
    
    this.setupEventListeners();
    this.hideLoading();
  }

  setupEventListeners() {
    // Auth tabs
    document.getElementById('loginTab').addEventListener('click', () => this.switchTab('login'));
    document.getElementById('registerTab').addEventListener('click', () => this.switchTab('register'));
    
    // Auth forms
    document.getElementById('loginForm').addEventListener('submit', (e) => this.handleLogin(e));
    document.getElementById('registerForm').addEventListener('submit', (e) => this.handleRegister(e));
    
    // Main app buttons
    document.getElementById('addFriendBtn').addEventListener('click', () => this.showAddFriendModal());
    document.getElementById('createGroupBtn').addEventListener('click', () => this.showCreateGroupModal());
    document.getElementById('settingsBtn').addEventListener('click', () => this.handleLogout());
    
    // Chat interactions
    document.getElementById('messageInput').addEventListener('input', (e) => this.handleMessageInput(e));
    document.getElementById('messageInput').addEventListener('keypress', (e) => {
      if (e.key === 'Enter') this.sendMessage();
    });
    document.getElementById('sendBtn').addEventListener('click', () => this.sendMessage());
    document.getElementById('backBtn').addEventListener('click', () => this.showChatsList());
    
    // Modals
    document.getElementById('addFriendSubmit').addEventListener('click', () => this.addFriend());
    document.getElementById('createGroupSubmit').addEventListener('click', () => this.createGroup());
    
    // Modal close buttons
    document.querySelectorAll('.close-btn').forEach(btn => {
      btn.addEventListener('click', (e) => this.closeModal(e.target.closest('.modal')));
    });
    
    // Click outside modal to close
    document.querySelectorAll('.modal').forEach(modal => {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) this.closeModal(modal);
      });
    });
    
    // Search functionality
    document.getElementById('searchInput').addEventListener('input', (e) => this.searchChats(e.target.value));
  }

  // Authentication methods
  switchTab(tab) {
    const loginTab = document.getElementById('loginTab');
    const registerTab = document.getElementById('registerTab');
    const loginForm = document.getElementById('loginForm');
    const registerForm = document.getElementById('registerForm');
    
    if (tab === 'login') {
      loginTab.classList.add('active');
      registerTab.classList.remove('active');
      loginForm.classList.remove('hidden');
      registerForm.classList.add('hidden');
    } else {
      registerTab.classList.add('active');
      loginTab.classList.remove('active');
      registerForm.classList.remove('hidden');
      loginForm.classList.add('hidden');
    }
  }

  async handleLogin(e) {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value;
    const password = document.getElementById('loginPassword').value;
    
    try {
      this.showLoading();
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      
      const data = await response.json();
      
      if (response.ok) {
        localStorage.setItem('tikMesaj_token', data.token);
        this.currentUser = data.user;
        this.initializeSocket();
        await this.loadChats();
        this.showMainScreen();
        this.showToast('Giriş başarılı!', 'success');
      } else {
        this.showToast(data.error || 'Giriş başarısız', 'error');
      }
    } catch (error) {
      console.error('Login error:', error);
      this.showToast('Sunucu hatası', 'error');
    } finally {
      this.hideLoading();
    }
  }

  async handleRegister(e) {
    e.preventDefault();
    const username = document.getElementById('registerUsername').value;
    const email = document.getElementById('registerEmail').value;
    const password = document.getElementById('registerPassword').value;
    
    if (password.length < 6) {
      this.showToast('Şifre en az 6 karakter olmalı', 'error');
      return;
    }
    
    try {
      this.showLoading();
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, email, password })
      });
      
      const data = await response.json();
      
      if (response.ok) {
        localStorage.setItem('tikMesaj_token', data.token);
        this.currentUser = data.user;
        this.initializeSocket();
        await this.loadChats();
        this.showMainScreen();
        this.showToast('Kayıt başarılı!', 'success');
      } else {
        this.showToast(data.error || 'Kayıt başarısız', 'error');
      }
    } catch (error) {
      console.error('Register error:', error);
      this.showToast('Sunucu hatası', 'error');
    } finally {
      this.hideLoading();
    }
  }

  async verifyToken(token) {
    const response = await fetch('/api/auth/verify', {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    
    if (response.ok) {
      const data = await response.json();
      this.currentUser = data.user;
      this.initializeSocket();
      await this.loadChats();
      return true;
    } else {
      throw new Error('Invalid token');
    }
  }

  async handleLogout() {
    try {
      const token = localStorage.getItem('tikMesaj_token');
      if (token) {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}` }
        });
      }
    } catch (error) {
      console.error('Logout error:', error);
    }
    
    localStorage.removeItem('tikMesaj_token');
    this.currentUser = null;
    this.currentChat = null;
    this.chats = [];
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    this.showAuthScreen();
    this.showToast('Çıkış yapıldı', 'success');
  }

  // Socket.io initialization
  initializeSocket() {
    this.socket = io();
    
    this.socket.on('connect', () => {
      console.log('Connected to server');
      // Join user's chat rooms
      const chatIds = this.chats.map(chat => chat.id);
      this.socket.emit('join_rooms', chatIds);
      this.socket.emit('user_online', this.currentUser.id);
    });
    
    this.socket.on('new_message', (messageData) => {
      this.handleNewMessage(messageData);
    });
    
    this.socket.on('user_typing', (data) => {
      this.handleUserTyping(data);
    });
    
    this.socket.on('user_status_change', (data) => {
      this.handleUserStatusChange(data);
    });
  }

  // Chat management
  async loadChats() {
    try {
      const token = localStorage.getItem('tikMesaj_token');
      const response = await fetch('/api/user/chats', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      
      if (response.ok) {
        const data = await response.json();
        this.chats = data.chats;
        this.renderChatsList();
        this.updateUserInfo();
      }
    } catch (error) {
      console.error('Load chats error:', error);
    }
  }

  renderChatsList() {
    const chatsList = document.getElementById('chatsList');
    
    if (this.chats.length === 0) {
      chatsList.innerHTML = `
        <div class="empty-state">
          <i class="fas fa-comments"></i>
          <p>Henüz sohbetiniz yok</p>
          <small>Arkadaş ekleyerek başlayın</small>
        </div>
      `;
      return;
    }
    
    chatsList.innerHTML = this.chats.map(chat => `
      <div class="chat-item" data-chat-id="${chat.id}" onclick="app.selectChat('${chat.id}')">
        <div class="chat-avatar">
          <i class="fas fa-${chat.type === 'group' ? 'users' : 'user'}"></i>
        </div>
        <div class="chat-info">
          <h4>${this.escapeHtml(chat.name)}</h4>
          <p>${chat.type === 'group' ? `${chat.members.length} üye` : 
              (chat.isOnline ? 'Çevrimiçi' : 'Çevrimdışı')}</p>
        </div>
        <div class="chat-meta">
          <span class="chat-time">Az önce</span>
        </div>
      </div>
    `).join('');
  }

  async selectChat(chatId) {
    this.currentChat = this.chats.find(chat => chat.id === chatId);
    if (!this.currentChat) return;
    
    // Mark as active
    document.querySelectorAll('.chat-item').forEach(item => item.classList.remove('active'));
    document.querySelector(`[data-chat-id="${chatId}"]`).classList.add('active');
    
    // Load messages
    await this.loadMessages(chatId);
    
    // Show chat view
    this.showChatView();
    
    // On mobile, hide sidebar
    if (window.innerWidth <= 768) {
      document.querySelector('.sidebar').classList.remove('mobile-open');
    }
  }

  async loadMessages(chatId) {
    try {
      const token = localStorage.getItem('tikMesaj_token');
      const response = await fetch(`/api/chat/${chatId}/messages`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      
      if (response.ok) {
        const data = await response.json();
        this.messages.set(chatId, data.messages);
        this.renderMessages();
      }
    } catch (error) {
      console.error('Load messages error:', error);
    }
  }

  renderMessages() {
    if (!this.currentChat) return;
    
    const messagesList = document.getElementById('messagesList');
    const messages = this.messages.get(this.currentChat.id) || [];
    
    messagesList.innerHTML = messages.map(message => {
      const isOwn = message.sender.id === this.currentUser.id;
      const time = new Date(message.createdAt).toLocaleTimeString('tr-TR', {
        hour: '2-digit',
        minute: '2-digit'
      });
      
      return `
        <div class="message ${isOwn ? 'own' : ''}">
          ${!isOwn ? `
            <div class="message-avatar">
              ${message.sender.username.charAt(0).toUpperCase()}
            </div>
          ` : ''}
          <div class="message-content">
            ${!isOwn && this.currentChat.type === 'group' ? `
              <div class="message-info">
                <span class="message-sender">${this.escapeHtml(message.sender.username)}</span>
              </div>
            ` : ''}
            <div class="message-bubble">
              <div class="message-text">${this.escapeHtml(message.content)}</div>
            </div>
            <div class="message-time">${time}</div>
          </div>
          ${isOwn ? `
            <div class="message-avatar">
              ${this.currentUser.username.charAt(0).toUpperCase()}
            </div>
          ` : ''}
        </div>
      `;
    }).join('');
    
    // Scroll to bottom
    const container = document.getElementById('messagesContainer');
    container.scrollTop = container.scrollHeight;
  }

  async sendMessage() {
    const input = document.getElementById('messageInput');
    const content = input.value.trim();
    
    if (!content || !this.currentChat) return;
    
    try {
      const token = localStorage.getItem('tikMesaj_token');
      const response = await fetch(`/api/chat/${this.currentChat.id}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ content })
      });
      
      if (response.ok) {
        const data = await response.json();
        
        // Add to local messages
        const messages = this.messages.get(this.currentChat.id) || [];
        messages.push(data.message);
        this.messages.set(this.currentChat.id, messages);
        
        // Emit to socket
        this.socket.emit('send_message', {
          chatId: this.currentChat.id,
          message: data.message
        });
        
        // Clear input and re-render
        input.value = '';
        this.handleMessageInput({ target: input });
        this.renderMessages();
      }
    } catch (error) {
      console.error('Send message error:', error);
      this.showToast('Mesaj gönderilemedi', 'error');
    }
  }

  handleNewMessage(messageData) {
    if (messageData.message.sender.id === this.currentUser.id) return;
    
    const messages = this.messages.get(messageData.chatId) || [];
    messages.push(messageData.message);
    this.messages.set(messageData.chatId, messages);
    
    if (this.currentChat && this.currentChat.id === messageData.chatId) {
      this.renderMessages();
    }
    
    // Update chat list (move to top, show last message, etc.)
    this.loadChats();
  }

  handleMessageInput(e) {
    const sendBtn = document.getElementById('sendBtn');
    sendBtn.disabled = e.target.value.trim() === '';
  }

  // Friend and group management
  showAddFriendModal() {
    document.getElementById('addFriendModal').classList.remove('hidden');
  }

  showCreateGroupModal() {
    document.getElementById('createGroupModal').classList.remove('hidden');
  }

  async addFriend() {
    const friendCode = document.getElementById('friendCodeInput').value.trim();
    
    if (!friendCode) {
      this.showToast('Arkadaşlık kodu girin', 'error');
      return;
    }
    
    try {
      const token = localStorage.getItem('tikMesaj_token');
      const response = await fetch('/api/user/add-friend', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ friendCode })
      });
      
      const data = await response.json();
      
      if (response.ok) {
        this.showToast('Arkadaş başarıyla eklendi!', 'success');
        this.closeModal(document.getElementById('addFriendModal'));
        document.getElementById('friendCodeInput').value = '';
        await this.loadChats();
      } else {
        this.showToast(data.error || 'Arkadaş eklenemedi', 'error');
      }
    } catch (error) {
      console.error('Add friend error:', error);
      this.showToast('Sunucu hatası', 'error');
    }
  }

  async createGroup() {
    const name = document.getElementById('groupNameInput').value.trim();
    const description = document.getElementById('groupDescInput').value.trim();
    
    if (!name) {
      this.showToast('Grup adı girin', 'error');
      return;
    }
    
    try {
      const token = localStorage.getItem('tikMesaj_token');
      const response = await fetch('/api/chat/create-group', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ name, description })
      });
      
      const data = await response.json();
      
      if (response.ok) {
        this.showToast(`Grup oluşturuldu! Davet kodu: ${data.chat.inviteCode}`, 'success');
        this.closeModal(document.getElementById('createGroupModal'));
        document.getElementById('groupNameInput').value = '';
        document.getElementById('groupDescInput').value = '';
        await this.loadChats();
      } else {
        this.showToast(data.error || 'Grup oluşturulamadı', 'error');
      }
    } catch (error) {
      console.error('Create group error:', error);
      this.showToast('Sunucu hatası', 'error');
    }
  }

  // UI state management
  showAuthScreen() {
    document.getElementById('authScreen').classList.remove('hidden');
    document.getElementById('mainScreen').classList.add('hidden');
  }

  showMainScreen() {
    document.getElementById('authScreen').classList.add('hidden');
    document.getElementById('mainScreen').classList.remove('hidden');
  }

  showChatView() {
    if (!this.currentChat) return;
    
    document.getElementById('noChatSelected').classList.add('hidden');
    document.getElementById('chatView').classList.remove('hidden');
    
    // Update chat header
    document.getElementById('chatName').textContent = this.currentChat.name;
    document.getElementById('chatStatus').textContent = 
      this.currentChat.type === 'group' 
        ? `${this.currentChat.members.length} üye`
        : (this.currentChat.isOnline ? 'Çevrimiçi' : 'Çevrimdışı');
  }

  showChatsList() {
    document.getElementById('noChatSelected').classList.remove('hidden');
    document.getElementById('chatView').classList.add('hidden');
    this.currentChat = null;
    
    // On mobile, show sidebar
    if (window.innerWidth <= 768) {
      document.querySelector('.sidebar').classList.add('mobile-open');
    }
  }

  updateUserInfo() {
    if (this.currentUser) {
      document.getElementById('currentUsername').textContent = this.currentUser.username;
      document.getElementById('currentFriendCode').textContent = `Kod: ${this.currentUser.friendCode}`;
    }
  }

  showLoading() {
    document.getElementById('loadingScreen').classList.remove('hidden');
  }

  hideLoading() {
    document.getElementById('loadingScreen').classList.add('hidden');
  }

  closeModal(modal) {
    modal.classList.add('hidden');
  }

  searchChats(query) {
    const chatItems = document.querySelectorAll('.chat-item');
    chatItems.forEach(item => {
      const chatName = item.querySelector('.chat-info h4').textContent.toLowerCase();
      if (chatName.includes(query.toLowerCase())) {
        item.style.display = 'flex';
      } else {
        item.style.display = 'none';
      }
    });
  }

  showToast(message, type = 'success') {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    
    container.appendChild(toast);
    
    setTimeout(() => {
      toast.remove();
    }, 5000);
  }

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  // Socket event handlers
  handleUserTyping(data) {
    // Show typing indicator
    console.log(`${data.username} is typing...`);
  }

  handleUserStatusChange(data) {
    // Update user online status in chat list
    console.log(`User ${data.userId} is ${data.isOnline ? 'online' : 'offline'}`);
  }
}

// Initialize app when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
  window.app = new TikMesajApp();
});