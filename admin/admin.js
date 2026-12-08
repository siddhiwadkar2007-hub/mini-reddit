/**
 * admin.js - Admin Panel Controller for Mini-Reddit
 * Aligned with Technical Paper Data Structure Mappings:
 *   1. Graph (Adjacency List)    -> Community Relationships
 *   2. Max-Heap / Priority Queue -> Posts & Recommendations
 *   3. Queue (FIFO)              -> Messages & Notifications
 *   4. Stack (LIFO)              -> Navigation & Action History
 */

document.addEventListener('DOMContentLoaded', () => {
    const adminLoginSection = document.getElementById('admin-login-section');
    const adminWorkspace = document.getElementById('admin-workspace');
    const adminUserBadge = document.getElementById('admin-user-badge');
    const adminLogoutBtn = document.getElementById('admin-logout-btn');

    const adminLoginForm = document.getElementById('admin-login-form');
    const adminLoginAlert = document.getElementById('admin-login-alert');
    const adminAlert = document.getElementById('admin-alert');

    const tabButtons = document.querySelectorAll('.admin-tab-btn');
    const tabSections = document.querySelectorAll('.view-section');

    const detailModal = document.getElementById('admin-detail-modal');
    const detailModalTitle = document.getElementById('detail-modal-title');
    const detailModalBody = document.getElementById('detail-modal-body');
    const closeDetailModal = document.getElementById('close-detail-modal');

    // Custom Data Structure instances used in Admin Panel
    const adminPostHeap = new MaxHeap();
    const adminNotifQueue = new Queue();

    function getAdminToken() {
        return localStorage.getItem('mini_reddit_admin_token') || localStorage.getItem('mini_reddit_token');
    }

    function escapeHtml(text) {
        if (!text) return '';
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function showAlert(msg, type = 'info', targetEl = adminAlert) {
        targetEl.textContent = msg;
        targetEl.className = 'alert-bar show ' + type;
        setTimeout(() => {
            targetEl.className = 'alert-bar';
        }, 3500);
    }

    async function adminFetch(url, options = {}) {
        const token = getAdminToken();
        const headers = options.headers || {};
        headers['Authorization'] = 'Bearer ' + token;
        if (options.body && !headers['Content-Type']) {
            headers['Content-Type'] = 'application/json';
        }

        const res = await fetch(url, { ...options, headers });
        const data = await res.json();

        if (!res.ok) {
            throw new Error(data.error || 'Admin request failed');
        }
        return data;
    }

    // ---------------------------------------------------------
    // ADMIN AUTHENTICATION CHECK
    // ---------------------------------------------------------
    async function checkAdminSession() {
        const token = getAdminToken();
        if (!token) {
            showLoginView();
            return;
        }

        try {
            const data = await adminFetch('/api/auth/me');
            if (data.user && data.user.role === 'admin') {
                showWorkspaceView(data.user);
            } else {
                showLoginView();
            }
        } catch (err) {
            showLoginView();
        }
    }

    function showLoginView() {
        adminLoginSection.style.display = 'block';
        adminWorkspace.style.display = 'none';
        adminUserBadge.style.display = 'none';
        adminLogoutBtn.style.display = 'none';
    }

    function showWorkspaceView(user) {
        adminLoginSection.style.display = 'none';
        adminWorkspace.style.display = 'block';
        adminUserBadge.style.display = 'inline-block';
        adminUserBadge.textContent = 'Admin: ' + user.username;
        adminLogoutBtn.style.display = 'inline-block';
        loadDashboard();
    }

    adminLoginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const identifier = document.getElementById('admin-identifier').value.trim();
        const password = document.getElementById('admin-password').value;

        try {
            const res = await fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ identifier, password, adminOnly: true })
            });
            const data = await res.json();

            if (!res.ok) {
                showAlert(data.error || 'Admin login failed.', 'error', adminLoginAlert);
                return;
            }

            localStorage.setItem('mini_reddit_admin_token', data.token);
            localStorage.setItem('mini_reddit_token', data.token);
            localStorage.setItem('mini_reddit_user', JSON.stringify(data.user));
            showWorkspaceView(data.user);
        } catch (err) {
            showAlert('Server connection failed.', 'error', adminLoginAlert);
        }
    });

    adminLogoutBtn.addEventListener('click', () => {
        localStorage.removeItem('mini_reddit_admin_token');
        localStorage.removeItem('mini_reddit_token');
        localStorage.removeItem('mini_reddit_user');
        showLoginView();
    });

    // ---------------------------------------------------------
    // TAB SWITCHING
    // ---------------------------------------------------------
    tabButtons.forEach((btn) => {
        btn.addEventListener('click', () => {
            tabButtons.forEach((b) => b.classList.remove('btn-primary'));
            btn.classList.add('btn-primary');

            tabSections.forEach((s) => s.classList.remove('active'));
            const tabName = btn.getAttribute('data-tab');
            document.getElementById('tab-' + tabName).classList.add('active');

            if (tabName === 'dashboard') loadDashboard();
            else if (tabName === 'users') loadUsers();
            else if (tabName === 'posts') loadPosts();
            else if (tabName === 'communities') loadCommunities();
            else if (tabName === 'notifications') loadNotifications();
            else if (tabName === 'spaces') loadSpaces();
            else if (tabName === 'ds-overview') loadDsStatus();
        });
    });

    // ---------------------------------------------------------
    // DETAIL MODAL HELPERS
    // ---------------------------------------------------------
    function openModal(title, htmlContent) {
        detailModalTitle.textContent = title;
        detailModalBody.innerHTML = htmlContent;
        detailModal.classList.add('open');
    }

    closeDetailModal.addEventListener('click', () => {
        detailModal.classList.remove('open');
    });

    // ---------------------------------------------------------
    // 1. DASHBOARD
    // ---------------------------------------------------------
    async function loadDashboard() {
        try {
            const data = await adminFetch('/api/admin/stats');
            const s = data.stats;
            document.getElementById('stat-users').textContent = s.users;
            document.getElementById('stat-posts').textContent = s.posts;
            document.getElementById('stat-communities').textContent = s.communities;
            document.getElementById('stat-comments').textContent = s.comments;
            document.getElementById('stat-notifications').textContent = s.notifications;
            document.getElementById('stat-spaces').textContent = s.spaces;
            document.getElementById('stat-participants').textContent = s.spaceParticipants;

            const postsTbody = document.getElementById('recent-posts-tbody');
            postsTbody.innerHTML = data.recentPosts.map((p) => `
                <tr>
                    <td>${p.id}</td>
                    <td>${escapeHtml(p.title)}</td>
                    <td>u/${escapeHtml(p.username)}</td>
                    <td>${escapeHtml(p.community_name)}</td>
                </tr>
            `).join('') || '<tr><td colspan="4">No posts yet.</td></tr>';

            const usersTbody = document.getElementById('recent-users-tbody');
            usersTbody.innerHTML = data.recentUsers.map((u) => `
                <tr>
                    <td>${u.id}</td>
                    <td>u/${escapeHtml(u.username)}</td>
                    <td>${escapeHtml(u.role)}</td>
                    <td>${u.is_active ? 'Active' : 'Deactivated'}</td>
                </tr>
            `).join('') || '<tr><td colspan="4">No users yet.</td></tr>';
        } catch (err) {
            showAlert(err.message, 'error');
        }
    }

    // ---------------------------------------------------------
    // 2. USER MANAGEMENT
    // ---------------------------------------------------------
    async function loadUsers() {
        try {
            const q = document.getElementById('admin-user-search').value.trim();
            const data = await adminFetch('/api/admin/users?q=' + encodeURIComponent(q));
            const tbody = document.getElementById('admin-users-tbody');
            tbody.innerHTML = '';

            if (data.users.length === 0) {
                tbody.innerHTML = '<tr><td colspan="7">No matching users found.</td></tr>';
                return;
            }

            data.users.forEach((user) => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${user.id}</td>
                    <td><strong>u/${escapeHtml(user.username)}</strong></td>
                    <td>${escapeHtml(user.email)}</td>
                    <td>${escapeHtml(user.role)}</td>
                    <td>${user.is_active ? '<span style="color:#155724;font-weight:bold;">Active</span>' : '<span style="color:#dc3545;font-weight:bold;">Deactivated</span>'}</td>
                    <td>${user.post_count} / ${user.comment_count}</td>
                    <td style="display:flex; gap:6px; flex-wrap:wrap;">
                        <button class="btn btn-sm view-user-btn">Details</button>
                        ${user.role !== 'admin'
                            ? `<button class="btn btn-sm toggle-user-btn">${user.is_active ? 'Deactivate' : 'Activate'}</button>
                               <button class="btn btn-sm btn-danger delete-user-btn">Delete</button>`
                            : '<span style="font-size:11px;color:#777;">Protected</span>'
                        }
                    </td>
                `;

                tr.querySelector('.view-user-btn').addEventListener('click', () => {
                    openModal('User Details: u/' + user.username, `
                        <p><strong>ID:</strong> ${user.id}</p>
                        <p><strong>Username:</strong> u/${escapeHtml(user.username)}</p>
                        <p><strong>Email:</strong> ${escapeHtml(user.email)}</p>
                        <p><strong>Role:</strong> ${escapeHtml(user.role)}</p>
                        <p><strong>Status:</strong> ${user.is_active ? 'Active' : 'Deactivated'}</p>
                        <p><strong>Posts Created:</strong> ${user.post_count}</p>
                        <p><strong>Comments Made:</strong> ${user.comment_count}</p>
                        <p><strong>Joined:</strong> ${escapeHtml(user.created_at)}</p>
                    `);
                });

                const toggleBtn = tr.querySelector('.toggle-user-btn');
                if (toggleBtn) {
                    toggleBtn.addEventListener('click', async () => {
                        try {
                            const res = await adminFetch(`/api/admin/users/${user.id}/toggle-active`, { method: 'PUT' });
                            showAlert(res.message, 'success');
                            loadUsers();
                        } catch (err) {
                            showAlert(err.message, 'error');
                        }
                    });
                }

                const delBtn = tr.querySelector('.delete-user-btn');
                if (delBtn) {
                    delBtn.addEventListener('click', async () => {
                        if (!confirm(`Delete user u/${user.username} and all their content?`)) return;
                        try {
                            const res = await adminFetch(`/api/admin/users/${user.id}`, { method: 'DELETE' });
                            showAlert(res.message, 'success');
                            loadUsers();
                        } catch (err) {
                            showAlert(err.message, 'error');
                        }
                    });
                }

                tbody.appendChild(tr);
            });
        } catch (err) {
            showAlert(err.message, 'error');
        }
    }

    document.getElementById('admin-user-search-btn').addEventListener('click', loadUsers);

    // ---------------------------------------------------------
    // 3. POST MANAGEMENT (MAX-HEAP)
    // ---------------------------------------------------------
    async function loadPosts() {
        try {
            const q = document.getElementById('admin-post-search').value.trim();
            const data = await adminFetch('/api/admin/posts?q=' + encodeURIComponent(q));

            adminPostHeap.clear();
            data.posts.forEach((p) => adminPostHeap.insert(p));
            const sortedPosts = adminPostHeap.getSortedPosts();

            const tbody = document.getElementById('admin-posts-tbody');
            tbody.innerHTML = '';

            if (sortedPosts.length === 0) {
                tbody.innerHTML = '<tr><td colspan="7">No posts found.</td></tr>';
                return;
            }

            sortedPosts.forEach((post) => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${post.id}</td>
                    <td><strong>${escapeHtml(post.title)}</strong></td>
                    <td>u/${escapeHtml(post.username)}</td>
                    <td>${escapeHtml(post.community_name)}</td>
                    <td><strong style="color:#ff4500;">Priority: ${post.priority_rank}</strong></td>
                    <td>${post.upvotes} / ${post.comment_count || 0}</td>
                    <td style="display:flex; gap:6px; flex-wrap:wrap;">
                        <button class="btn btn-sm view-post-btn">View &amp; Comments</button>
                        <button class="btn btn-sm btn-danger delete-post-btn">Delete</button>
                    </td>
                `;

                tr.querySelector('.view-post-btn').addEventListener('click', async () => {
                    try {
                        const cData = await adminFetch(`/api/posts/${post.id}/comments`);
                        const commentsHtml = cData.comments.length
                            ? cData.comments.map((c) => `<div class="comment-item"><strong>u/${escapeHtml(c.username)}:</strong> ${escapeHtml(c.content)}</div>`).join('')
                            : '<p style="color:#777;">No comments on this post.</p>';

                        openModal('Post Details #' + post.id, `
                            <p><strong>Title:</strong> ${escapeHtml(post.title)}</p>
                            <p><strong>Author:</strong> u/${escapeHtml(post.username)} | <strong>Community:</strong> ${escapeHtml(post.community_name)}</p>
                            <p><strong>Rank:</strong> Priority: ${post.priority_rank} (Engagement: ${post.upvotes + (post.comment_count || 0)} = ${post.upvotes} likes + ${post.comment_count || 0} comments)</p>
                            <p style="margin: 8px 0;"><strong>Description:</strong><br>${escapeHtml(post.description)}</p>
                            <p><strong>Hashtags:</strong> ${escapeHtml(post.hashtags || 'None')}</p>
                            <hr style="margin: 10px 0;">
                            <strong>Comments (${cData.comments.length}):</strong>
                            <div style="margin-top: 6px;">${commentsHtml}</div>
                        `);
                    } catch (err) {
                        showAlert(err.message, 'error');
                    }
                });

                tr.querySelector('.delete-post-btn').addEventListener('click', async () => {
                    if (!confirm(`Delete post #${post.id} from SQLite and Max-Heap?`)) return;
                    try {
                        const res = await adminFetch(`/api/admin/posts/${post.id}`, { method: 'DELETE' });
                        adminPostHeap.removeById(post.id);
                        showAlert(res.message, 'success');
                        loadPosts();
                    } catch (err) {
                        showAlert(err.message, 'error');
                    }
                });

                tbody.appendChild(tr);
            });
        } catch (err) {
            showAlert(err.message, 'error');
        }
    }

    document.getElementById('admin-post-search-btn').addEventListener('click', loadPosts);

    // ---------------------------------------------------------
    // 4. COMMUNITY MANAGEMENT (GRAPH)
    // ---------------------------------------------------------
    const commForm = document.getElementById('admin-community-form');
    const editCommIdInput = document.getElementById('edit-comm-id');
    const commNameInput = document.getElementById('admin-comm-name');
    const commDescInput = document.getElementById('admin-comm-desc');
    const commSubmitBtn = document.getElementById('admin-comm-submit-btn');
    const commCancelBtn = document.getElementById('admin-comm-cancel-btn');
    const commFormHeading = document.getElementById('comm-form-heading');

    function resetCommunityForm() {
        editCommIdInput.value = '';
        commNameInput.value = '';
        commDescInput.value = '';
        commFormHeading.textContent = 'Create New Community';
        commSubmitBtn.textContent = 'Create Community';
        commCancelBtn.style.display = 'none';
    }

    commCancelBtn.addEventListener('click', resetCommunityForm);

    commForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const editId = editCommIdInput.value;
        const name = commNameInput.value.trim();
        const description = commDescInput.value.trim();

        try {
            if (editId) {
                await adminFetch(`/api/admin/communities/${editId}`, {
                    method: 'PUT',
                    body: JSON.stringify({ name, description })
                });
                showAlert('Community updated.', 'success');
            } else {
                await adminFetch('/api/admin/communities', {
                    method: 'POST',
                    body: JSON.stringify({ name, description })
                });
                showAlert('Community created.', 'success');
            }
            resetCommunityForm();
            loadCommunities();
        } catch (err) {
            showAlert(err.message, 'error');
        }
    });

    async function loadCommunities() {
        try {
            const data = await adminFetch('/api/admin/communities');
            const tbody = document.getElementById('admin-communities-tbody');
            tbody.innerHTML = '';

            data.communities.forEach((c) => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${c.id}</td>
                    <td><strong>${escapeHtml(c.name)}</strong></td>
                    <td>${escapeHtml(c.description)}</td>
                    <td>${c.member_count} / ${c.post_count}</td>
                    <td style="display:flex; gap:6px;">
                        <button class="btn btn-sm edit-comm-btn">Edit</button>
                        <button class="btn btn-sm btn-danger delete-comm-btn">Delete</button>
                    </td>
                `;

                tr.querySelector('.edit-comm-btn').addEventListener('click', () => {
                    editCommIdInput.value = c.id;
                    commNameInput.value = c.name;
                    commDescInput.value = c.description;
                    commFormHeading.textContent = 'Edit Community #' + c.id;
                    commSubmitBtn.textContent = 'Save Changes';
                    commCancelBtn.style.display = 'inline-block';
                });

                tr.querySelector('.delete-comm-btn').addEventListener('click', async () => {
                    if (!confirm(`Delete ${c.name} and all its posts?`)) return;
                    try {
                        const res = await adminFetch(`/api/admin/communities/${c.id}`, { method: 'DELETE' });
                        showAlert(res.message, 'success');
                        loadCommunities();
                    } catch (err) {
                        showAlert(err.message, 'error');
                    }
                });

                tbody.appendChild(tr);
            });
        } catch (err) {
            showAlert(err.message, 'error');
        }
    }

    // ---------------------------------------------------------
    // 5. NOTIFICATION MANAGEMENT (FIFO QUEUE)
    // ---------------------------------------------------------
    async function loadNotifications() {
        try {
            const data = await adminFetch('/api/admin/notifications');
            adminNotifQueue.clear();
            data.notifications.forEach((n) => adminNotifQueue.enqueue(n));

            const items = adminNotifQueue.getElements();
            const tbody = document.getElementById('admin-notifications-tbody');
            tbody.innerHTML = '';

            if (items.length === 0) {
                tbody.innerHTML = '<tr><td colspan="7">FIFO Queue is empty.</td></tr>';
                return;
            }

            items.forEach((n, idx) => {
                const posLabel = idx === 0 ? 'FRONT (Oldest)' : idx === items.length - 1 ? 'REAR (Newest)' : `Index ${idx}`;
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${n.id}</td>
                    <td><strong>${posLabel}</strong></td>
                    <td>u/${escapeHtml(n.username || 'User')}</td>
                    <td>${escapeHtml(n.type)}</td>
                    <td>${escapeHtml(n.message)}</td>
                    <td>${n.is_read ? 'Read' : 'Unread'}</td>
                    <td><button class="btn btn-sm btn-danger delete-notif-btn">Delete</button></td>
                `;

                tr.querySelector('.delete-notif-btn').addEventListener('click', async () => {
                    try {
                        const res = await adminFetch(`/api/admin/notifications/${n.id}`, { method: 'DELETE' });
                        adminNotifQueue.deleteById(n.id);
                        showAlert(res.message, 'success');
                        loadNotifications();
                    } catch (err) {
                        showAlert(err.message, 'error');
                    }
                });

                tbody.appendChild(tr);
            });
        } catch (err) {
            showAlert(err.message, 'error');
        }
    }

    document.getElementById('admin-dequeue-notif-btn').addEventListener('click', async () => {
        if (adminNotifQueue.isEmpty()) {
            showAlert('Queue is empty!', 'info');
            return;
        }
        try {
            const res = await adminFetch('/api/admin/notifications/dequeue', { method: 'POST' });
            adminNotifQueue.dequeue();
            showAlert(`Dequeued oldest item: "${res.dequeued.message}"`, 'success');
            loadNotifications();
        } catch (err) {
            showAlert(err.message, 'error');
        }
    });

    // ---------------------------------------------------------
    // 6. SPACES MANAGEMENT
    // ---------------------------------------------------------
    const spaceForm = document.getElementById('admin-space-form');
    const editSpaceIdInput = document.getElementById('edit-space-id');
    const spaceNameInput = document.getElementById('admin-space-name');
    const spaceHostInput = document.getElementById('admin-space-host');
    const spaceDescInput = document.getElementById('admin-space-desc');
    const spaceSubmitBtn = document.getElementById('admin-space-submit-btn');
    const spaceCancelBtn = document.getElementById('admin-space-cancel-btn');
    const spaceFormHeading = document.getElementById('space-form-heading');

    function resetSpaceForm() {
        editSpaceIdInput.value = '';
        spaceNameInput.value = '';
        spaceHostInput.value = '';
        spaceDescInput.value = '';
        spaceFormHeading.textContent = 'Create New Live Space';
        spaceSubmitBtn.textContent = 'Create Space';
        spaceCancelBtn.style.display = 'none';
    }

    spaceCancelBtn.addEventListener('click', resetSpaceForm);

    spaceForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const editId = editSpaceIdInput.value;
        const name = spaceNameInput.value.trim();
        const host_name = spaceHostInput.value.trim();
        const description = spaceDescInput.value.trim();

        try {
            if (editId) {
                await adminFetch(`/api/admin/spaces/${editId}`, {
                    method: 'PUT',
                    body: JSON.stringify({ name, host_name, description })
                });
                showAlert('Space updated.', 'success');
            } else {
                await adminFetch('/api/admin/spaces', {
                    method: 'POST',
                    body: JSON.stringify({ name, host_name, description })
                });
                showAlert('Space created.', 'success');
            }
            resetSpaceForm();
            loadSpaces();
        } catch (err) {
            showAlert(err.message, 'error');
        }
    });

    async function loadSpaces() {
        try {
            const data = await adminFetch('/api/admin/spaces');
            const container = document.getElementById('admin-spaces-list');
            container.innerHTML = '';

            if (data.spaces.length === 0) {
                container.innerHTML = '<div class="card">No Spaces created yet.</div>';
                return;
            }

            data.spaces.forEach((sp) => {
                const card = document.createElement('div');
                card.className = 'card';

                card.innerHTML = `
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:12px;">
                        <div>
                            <h3>${escapeHtml(sp.name)}</h3>
                            <div style="font-size:12px; color:#666;">Host: u/${escapeHtml(sp.host_name)} &bull; Participants: <strong>${sp.participant_count}</strong></div>
                            <p style="margin-top:4px;">${escapeHtml(sp.description)}</p>
                        </div>
                        <div style="display:flex; gap:6px;">
                            <button class="btn btn-sm edit-space-btn">Edit</button>
                            <button class="btn btn-sm btn-danger delete-space-btn">Delete</button>
                        </div>
                    </div>
                    <div style="margin-top:10px; padding-top:8px; border-top:1px solid #eeeeee;">
                        <strong style="font-size:12px;">Participants:</strong>
                        <div class="participant-chips" id="space-chips-${sp.id}"></div>
                    </div>
                `;

                const chipsEl = card.querySelector(`#space-chips-${sp.id}`);
                if (sp.participants.length === 0) {
                    chipsEl.innerHTML = '<span style="font-size:12px; color:#777;">No participants.</span>';
                } else {
                    sp.participants.forEach((username) => {
                        const chip = document.createElement('span');
                        chip.className = 'participant-chip';
                        chip.innerHTML = `u/${escapeHtml(username)} <button class="btn btn-sm btn-danger" style="padding:0 5px; margin-left:4px;" title="Remove participant">&times;</button>`;
                        chip.querySelector('button').addEventListener('click', async () => {
                            try {
                                const res = await adminFetch(`/api/admin/spaces/${sp.id}/participants/${encodeURIComponent(username)}`, {
                                    method: 'DELETE'
                                });
                                showAlert(res.message, 'success');
                                loadSpaces();
                            } catch (err) {
                                showAlert(err.message, 'error');
                            }
                        });
                        chipsEl.appendChild(chip);
                    });
                }

                card.querySelector('.edit-space-btn').addEventListener('click', () => {
                    editSpaceIdInput.value = sp.id;
                    spaceNameInput.value = sp.name;
                    spaceHostInput.value = sp.host_name;
                    spaceDescInput.value = sp.description;
                    spaceFormHeading.textContent = 'Edit Space #' + sp.id;
                    spaceSubmitBtn.textContent = 'Save Changes';
                    spaceCancelBtn.style.display = 'inline-block';
                });

                card.querySelector('.delete-space-btn').addEventListener('click', async () => {
                    if (!confirm(`Delete Space "${sp.name}"?`)) return;
                    try {
                        const res = await adminFetch(`/api/admin/spaces/${sp.id}`, { method: 'DELETE' });
                        showAlert(res.message, 'success');
                        loadSpaces();
                    } catch (err) {
                        showAlert(err.message, 'error');
                    }
                });

                container.appendChild(card);
            });
        } catch (err) {
            showAlert(err.message, 'error');
        }
    }

    // ---------------------------------------------------------
    // 7. DATA STRUCTURE LIVE SNAPSHOT
    // ---------------------------------------------------------
    async function loadDsStatus() {
        const snapshotEl = document.getElementById('live-ds-snapshot');
        try {
            const data = await adminFetch('/api/admin/ds-status');
            const adjEntries = Object.keys(data.adjacencyList || {})
                .map((v) => `${v} -> [${data.adjacencyList[v].join(', ')}]`)
                .join(' | ');

            const topKStr = (data.maxHeapTopK || [])
                .map((p) => `Priority: ${p.priority_rank} — "${p.title}"`)
                .join(' | ');

            snapshotEl.innerHTML = `
                <p><strong>1. Graph (Adjacency List):</strong> |V| = ${data.graphStats.verticesCount} vertices, |E| = ${data.graphStats.edgesCount} edges<br>
                <span style="font-size:12px; color:#555;">${escapeHtml(adjEntries)}</span></p>

                <p style="margin-top:8px;"><strong>2. Max-Heap / Priority Queue:</strong> ${data.maxHeapSize} posts |
                Top Ranked Post: ${data.maxHeapTopPost ? `"${escapeHtml(data.maxHeapTopPost.title)}" (Priority: 1)` : 'None'}<br>
                <span style="font-size:12px; color:#555;">Top-3 Recommendations: ${escapeHtml(topKStr || 'None')}</span></p>

                <p style="margin-top:8px;"><strong>3. Queue (FIFO):</strong> ${data.queueSize} items |
                Front (Oldest): ${data.queueFront ? escapeHtml(data.queueFront.message) : 'Queue is empty'}</p>

                <p style="margin-top:8px;"><strong>4. Stack (LIFO):</strong> Maintained in <code>js/stack.js</code> per active user session for O(1) Push / Pop Back navigation and action history.</p>
            `;
        } catch (err) {
            snapshotEl.textContent = 'Could not load live Data Structure status.';
        }
    }

    checkAdminSession();
});
