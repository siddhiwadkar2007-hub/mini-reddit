/**
 * main.js - User Panel Controller for Mini-Reddit
 * Aligned with Technical Paper Data Structure Mappings:
 *   1. Graph (js/graph.js)     -> User and Community Relationships
 *   2. MaxHeap (js/maxHeap.js) -> Home Feed and Post Recommendations (Priority = Likes + Comments)
 *   3. Queue (js/queue.js)     -> Messages and Notifications (FIFO)
 *   4. Stack (js/stack.js)     -> Navigation and Action History (LIFO)
 */

document.addEventListener('DOMContentLoaded', () => {
    const token = localStorage.getItem('mini_reddit_token');
    const storedUser = localStorage.getItem('mini_reddit_user');

    if (!token || !storedUser) {
        window.location.href = 'login.html';
        return;
    }

    let currentUser = JSON.parse(storedUser);

    // ---------------------------------------------------------
    // FOUR CUSTOM DATA STRUCTURE INSTANCES
    // ---------------------------------------------------------
    const socialGraph = new Graph();
    const feedMaxHeap = new MaxHeap();
    const inboxQueue = new Queue();
    const historyStack = new Stack();

    let allCommunities = [];
    let currentFeedFilter = { type: 'all', communityId: null, communityName: null, searchTag: null };
    let currentSortMode = 'new'; // 'new' or 'popular'
    let openCommentsPostId = null;

    // ---------------------------------------------------------
    // DOM REFERENCES
    // ---------------------------------------------------------
    const navUsernameEl = document.getElementById('nav-username');
    const adminLinkBtn = document.getElementById('admin-link-btn');
    const logoutBtn = document.getElementById('logout-btn');
    const navBackBtn = document.getElementById('nav-back-btn');
    const historyBackBtn = document.getElementById('history-back-btn');
    const mainAlertEl = document.getElementById('main-alert');

    const topNotifBtn = document.getElementById('top-notif-btn');
    const topNotifCountEl = document.getElementById('top-notif-count');
    const sideNotifCountEl = document.getElementById('side-notif-count');
    const sideStackCountEl = document.getElementById('side-stack-count');

    const sideNavBtns = document.querySelectorAll('.side-nav-btn');
    const viewSections = document.querySelectorAll('.view-section');

    const postsContainerEl = document.getElementById('posts-container');
    const feedHeadingEl = document.getElementById('feed-heading');
    const feedSubheadingEl = document.getElementById('feed-subheading');
    const resetFeedBtn = document.getElementById('reset-feed-btn');
    const sortNewBtn = document.getElementById('sort-new-btn');
    const sortPopularBtn = document.getElementById('sort-popular-btn');

    const communitiesContainerEl = document.getElementById('communities-container');
    const graphAdjacencyViewEl = document.getElementById('graph-adjacency-view');
    const joinedCommunitiesSidebarEl = document.getElementById('joined-communities-sidebar');
    const suggestedCommunitiesListEl = document.getElementById('suggested-communities-list');
    const recommendedPostsListEl = document.getElementById('recommended-posts-list');
    const trendingHashtagsListEl = document.getElementById('trending-hashtags-list');

    const notificationsContainerEl = document.getElementById('notifications-container');
    const processNextNotifBtn = document.getElementById('process-next-notif-btn');
    const sendMessageForm = document.getElementById('send-message-form');
    const msgRecipientSelect = document.getElementById('msg-recipient-select');
    const msgTextInput = document.getElementById('msg-text-input');

    const spacesContainerEl = document.getElementById('spaces-container');
    const historyStackListEl = document.getElementById('history-stack-list');

    // Search & Create Post Modal
    const hashtagSearchForm = document.getElementById('hashtag-search-form');
    const hashtagSearchInput = document.getElementById('hashtag-search-input');

    const createPostModal = document.getElementById('create-post-modal');
    const openCreatePostBtn = document.getElementById('open-create-post-btn');
    const feedCreatePostBtn = document.getElementById('feed-create-post-btn');
    const closePostModalBtn = document.getElementById('close-post-modal-btn');
    const cancelPostModalBtn = document.getElementById('cancel-post-modal-btn');
    const createPostForm = document.getElementById('create-post-form');
    const postCommunitySelect = document.getElementById('post-community-select');

    // ---------------------------------------------------------
    // HELPERS
    // ---------------------------------------------------------
    function showAlert(message, type = 'info') {
        mainAlertEl.textContent = message;
        mainAlertEl.className = 'alert-bar show ' + type;
        setTimeout(() => {
            mainAlertEl.className = 'alert-bar';
        }, 3500);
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

    function formatTime(dateStr) {
        if (!dateStr) return 'Just now';
        const d = new Date(dateStr.replace(' ', 'T') + 'Z');
        if (isNaN(d.getTime())) return dateStr;
        return d.toLocaleString();
    }

    async function apiFetch(url, options = {}) {
        const headers = options.headers || {};
        headers['Authorization'] = 'Bearer ' + token;
        if (options.body && !headers['Content-Type']) {
            headers['Content-Type'] = 'application/json';
        }

        const response = await fetch(url, { ...options, headers });
        const data = await response.json();

        if (response.status === 401) {
            localStorage.removeItem('mini_reddit_token');
            localStorage.removeItem('mini_reddit_user');
            window.location.href = 'login.html';
            throw new Error('Session expired.');
        }

        if (!response.ok) {
            throw new Error(data.error || 'Request failed');
        }
        return data;
    }

    // ---------------------------------------------------------
    // 4. STACK (LIFO) - NAVIGATION & ACTION HISTORY
    // ---------------------------------------------------------
    function recordHistory(viewName, label, filterSnapshot = null, actionNote = null) {
        historyStack.push({
            view: viewName,
            label: label,
            filter: filterSnapshot ? { ...filterSnapshot } : { ...currentFeedFilter },
            sortMode: currentSortMode,
            actionNote: actionNote,
            time: new Date().toLocaleTimeString()
        });
        updateHistoryUI();
    }

    function updateHistoryUI() {
        const depth = historyStack.size();
        sideStackCountEl.textContent = depth;
        navBackBtn.disabled = depth <= 1;
        historyBackBtn.disabled = depth <= 1;

        const items = historyStack.getElementsTopToBottom();
        if (items.length === 0) {
            historyStackListEl.innerHTML = '<span style="font-size: 12px; color: #777;">Stack is empty.</span>';
            return;
        }

        historyStackListEl.innerHTML = '';
        for (let i = 0; i < items.length; i++) {
            const item = items[i];
            const isTop = i === 0;
            const row = document.createElement('div');
            row.className = 'list-item-card';
            row.style.marginBottom = '8px';
            if (isTop) {
                row.style.borderLeft = '4px solid #ff4500';
            }

            row.innerHTML = `
                <div>
                    <strong>${escapeHtml(item.label)}</strong>
                    ${item.actionNote ? `<div style="font-size:12px; color:#555;">Action: ${escapeHtml(item.actionNote)}</div>` : ''}
                    <div style="font-size:11px; color:#777;">Recorded at ${escapeHtml(item.time)}</div>
                </div>
                <span class="priority-badge ${isTop ? 'p2' : 'p1'}">${isTop ? 'TOP (LIFO)' : 'Depth ' + (items.length - i)}</span>
            `;
            historyStackListEl.appendChild(row);
        }
    }

    function handleBackNavigation() {
        if (historyStack.size() <= 1) {
            showAlert('You are at the initial page (Stack bottom).', 'info');
            return;
        }

        const popped = historyStack.pop();
        const previous = historyStack.peek();
        updateHistoryUI();

        if (previous) {
            currentFeedFilter = { ...previous.filter };
            currentSortMode = previous.sortMode || 'new';
            updateSortButtonsUI();
            applyViewUI(previous.view);

            if (previous.view === 'home' || previous.view === 'my-feed') {
                loadPosts();
            } else if (previous.view === 'communities') {
                loadCommunities();
            } else if (previous.view === 'notifications') {
                loadNotifications();
            } else if (previous.view === 'spaces') {
                loadSpaces();
            }
            showAlert(`Back: Popped "${popped.label}" from Stack.`, 'info');
        }
    }

    navBackBtn.addEventListener('click', handleBackNavigation);
    historyBackBtn.addEventListener('click', handleBackNavigation);

    function applyViewUI(viewName) {
        viewSections.forEach((sec) => sec.classList.remove('active'));
        sideNavBtns.forEach((btn) => btn.classList.remove('active'));

        const targetSectionId = viewName === 'my-feed' ? 'view-home' : 'view-' + viewName;
        const targetEl = document.getElementById(targetSectionId);
        if (targetEl) {
            targetEl.classList.add('active');
        }

        const activeBtn = document.querySelector(`.side-nav-btn[data-view="${viewName}"]`);
        if (activeBtn) {
            activeBtn.classList.add('active');
        }
    }

    function navigateTo(viewName, label, record = true) {
        applyViewUI(viewName);
        if (record) {
            recordHistory(viewName, label, currentFeedFilter);
        }
    }

    // ---------------------------------------------------------
    // AUTH CHECK & HEADER SETUP
    // ---------------------------------------------------------
    async function verifySession() {
        try {
            const data = await apiFetch('/api/auth/me');
            currentUser = data.user;
            localStorage.setItem('mini_reddit_user', JSON.stringify(currentUser));
            navUsernameEl.textContent = 'u/' + currentUser.username;

            if (currentUser.role === 'admin') {
                adminLinkBtn.style.display = 'inline-block';
            }
        } catch (err) {
            console.error(err);
        }
    }

    logoutBtn.addEventListener('click', () => {
        localStorage.removeItem('mini_reddit_token');
        localStorage.removeItem('mini_reddit_user');
        window.location.href = 'login.html';
    });

    // ---------------------------------------------------------
    // 2. MAX-HEAP - HOME FEED & POST RECOMMENDATIONS
    // ---------------------------------------------------------
    function updateSortButtonsUI() {
        if (currentSortMode === 'popular') {
            sortPopularBtn.classList.add('btn-primary');
            sortNewBtn.classList.remove('btn-primary');
        } else {
            sortNewBtn.classList.add('btn-primary');
            sortPopularBtn.classList.remove('btn-primary');
        }
    }

    async function loadPosts() {
        try {
            const params = ['sort=' + encodeURIComponent(currentSortMode)];

            if (currentFeedFilter.type === 'joined') {
                params.push('mode=joined');
                feedHeadingEl.textContent = 'My Communities Feed';
                feedSubheadingEl.textContent = currentSortMode === 'popular'
                    ? 'Popular posts (Max-Heap priority = Likes + Comments) from your communities'
                    : 'Newest posts from communities you have joined';
                resetFeedBtn.style.display = 'inline-block';
            } else if (currentFeedFilter.type === 'community') {
                params.push('community_id=' + encodeURIComponent(currentFeedFilter.communityId));
                feedHeadingEl.textContent = currentFeedFilter.communityName;
                feedSubheadingEl.textContent = currentSortMode === 'popular'
                    ? 'Popular posts in ' + currentFeedFilter.communityName
                    : 'Newest posts in ' + currentFeedFilter.communityName;
                resetFeedBtn.style.display = 'inline-block';
            } else {
                feedHeadingEl.textContent = 'Home Feed';
                feedSubheadingEl.textContent = currentSortMode === 'popular'
                    ? 'Popular feed: Ranked by Max-Heap Priority (Likes + Comments)'
                    : 'New feed: Showing newest posts first';
                resetFeedBtn.style.display = 'none';
            }

            const data = await apiFetch('/api/posts?' + params.join('&'));

            // Populate client MaxHeap instance with fetched posts
            feedMaxHeap.clear();
            for (let i = 0; i < data.posts.length; i++) {
                feedMaxHeap.insert(data.posts[i]);
            }

            renderPostsFromMaxHeap();
            loadRecommendations();
        } catch (err) {
            showAlert(err.message, 'error');
        }
    }

    async function loadRecommendations() {
        try {
            const data = await apiFetch('/api/posts/recommendations?k=3');
            recommendedPostsListEl.innerHTML = '';

            if (!data.recommendations || data.recommendations.length === 0) {
                recommendedPostsListEl.innerHTML = '<span style="font-size:12px; color:#777;">No recommendations yet.</span>';
                return;
            }

            for (let i = 0; i < data.recommendations.length; i++) {
                const post = data.recommendations[i];
                const row = document.createElement('div');
                row.className = 'trending-tag-row';
                row.style.flexDirection = 'column';
                row.style.alignItems = 'flex-start';
                row.innerHTML = `
                    <div style="font-weight:bold; font-size:13px; color:#1c1c1c;">#${i + 1} ${escapeHtml(post.title)}</div>
                    <div style="font-size:11px; color:#666;">
                        ${escapeHtml(post.community_name)} &bull; <strong style="color:#ff4500;">Priority: ${post.priority_rank || (i + 1)}</strong>
                    </div>
                `;
                row.addEventListener('click', () => {
                    currentFeedFilter = { type: 'all', communityId: null, communityName: null, searchTag: null };
                    currentSortMode = 'popular';
                    updateSortButtonsUI();
                    navigateTo('home', 'Popular Recommendations (Max-Heap)', true);
                    loadPosts();
                });
                recommendedPostsListEl.appendChild(row);
            }
        } catch (err) {
            console.error(err);
        }
    }

    function renderPostsFromMaxHeap() {
        postsContainerEl.innerHTML = '';

        // Use MaxHeap for Popular (Priority 1, 2, 3...) or Newest-first order
        const posts = feedMaxHeap.getPostsByMode(currentSortMode);

        if (posts.length === 0) {
            postsContainerEl.innerHTML = `
                <div class="card" style="text-align: center; color: #666;">
                    No posts found here yet. Try creating a new post or switching back to Home Feed!
                </div>
            `;
            return;
        }

        for (let i = 0; i < posts.length; i++) {
            const post = posts[i];
            const card = createPostCardElement(post);
            postsContainerEl.appendChild(card);

            if (openCommentsPostId === post.id) {
                const box = card.querySelector('.comments-box');
                const listEl = card.querySelector('.comments-list');
                box.classList.add('open');
                loadCommentsForPost(post.id, listEl);
            }
        }
    }

    function createPostCardElement(post) {
        const card = document.createElement('article');
        card.className = 'post-card';
        card.setAttribute('data-post-id', post.id);

        const likesCount = Number(post.upvotes) || 0;
        const commentCount = Number(post.comment_count) || 0;
        const engagementScore = likesCount + commentCount;
        const priorityRank = post.priority_rank || 1;
        const netVotes = likesCount - Number(post.downvotes || 0);
        const avatarLetter = post.username ? post.username[0].toUpperCase() : 'U';
        const isOwnerOrAdmin = post.user_id === currentUser.id || currentUser.role === 'admin';

        const tags = (post.hashtags || '').match(/#[a-zA-Z0-9_]+/g) || [];
        let tagsHtml = '';
        if (tags.length > 0) {
            tagsHtml = '<div class="hashtag-row">';
            for (let t = 0; t < tags.length; t++) {
                tagsHtml += `<span class="hashtag-pill" data-tag="${escapeHtml(tags[t])}">${escapeHtml(tags[t])}</span>`;
            }
            tagsHtml += '</div>';
        }

        card.innerHTML = `
            <div class="vote-column">
                <button class="vote-btn up" title="Like / Upvote">&#9650;</button>
                <span class="vote-score">${netVotes}</span>
                <button class="vote-btn down" title="Downvote">&#9660;</button>
            </div>
            <div class="post-content-col">
                <div class="post-meta">
                    <span class="avatar-circle">${escapeHtml(avatarLetter)}</span>
                    <span class="community-link">${escapeHtml(post.community_name)}</span>
                    <span>&bull;</span>
                    <span>Posted by u/${escapeHtml(post.username)}</span>
                    <span>&bull;</span>
                    <span>${escapeHtml(formatTime(post.created_at))}</span>
                </div>
                <h3 class="post-title">${escapeHtml(post.title)}</h3>
                <p class="post-description">${escapeHtml(post.description)}</p>
                ${tagsHtml}
                <div class="post-footer">
                    <button class="btn btn-sm like-post-btn" title="Like Post">&#128077; Likes (${likesCount})</button>
                    <button class="btn btn-sm toggle-comments-btn">Comments (${commentCount})</button>
                    <button class="btn btn-sm share-post-btn">Share</button>
                    ${isOwnerOrAdmin ? '<button class="btn btn-sm btn-danger delete-post-btn">Delete</button>' : ''}
                    <span class="post-priority-tag" title="Max-Heap Rank (Total Engagement: ${engagementScore})">Priority: ${priorityRank}</span>
                </div>
                <div class="comments-box">
                    <div class="comments-list">Loading comments...</div>
                    <form class="comment-form">
                        <input type="text" placeholder="Write a comment... (use @username to mention)" required>
                        <button type="submit" class="btn btn-primary btn-sm">Reply</button>
                    </form>
                </div>
            </div>
        `;

        card.querySelector('.community-link').addEventListener('click', () => {
            currentFeedFilter = {
                type: 'community',
                communityId: post.community_id,
                communityName: post.community_name,
                searchTag: null
            };
            navigateTo('home', 'Community: ' + post.community_name, true);
            loadPosts();
        });

        card.querySelectorAll('.hashtag-pill').forEach((pill) => {
            pill.addEventListener('click', () => {
                const tag = pill.getAttribute('data-tag');
                hashtagSearchInput.value = tag;
                performPostSearch(tag);
            });
        });

        async function handleLikePost() {
            try {
                const res = await apiFetch(`/api/posts/${post.id}/vote`, {
                    method: 'POST',
                    body: JSON.stringify({ type: 'up' })
                });
                feedMaxHeap.updatePost(post.id, {
                    upvotes: res.upvotes,
                    downvotes: res.downvotes,
                    comment_count: res.comment_count,
                    priority_score: res.priority_score
                });
                recordHistory(currentFeedFilter.type === 'joined' ? 'my-feed' : 'home', 'Action: Liked Post #' + post.id, currentFeedFilter, `Priority updated to ${res.priority_score}`);
                renderPostsFromMaxHeap();
                loadRecommendations();
            } catch (err) {
                showAlert(err.message, 'error');
            }
        }

        card.querySelector('.vote-btn.up').addEventListener('click', handleLikePost);
        card.querySelector('.like-post-btn').addEventListener('click', handleLikePost);

        card.querySelector('.vote-btn.down').addEventListener('click', async () => {
            try {
                const res = await apiFetch(`/api/posts/${post.id}/vote`, {
                    method: 'POST',
                    body: JSON.stringify({ type: 'down' })
                });
                feedMaxHeap.updatePost(post.id, {
                    upvotes: res.upvotes,
                    downvotes: res.downvotes,
                    comment_count: res.comment_count,
                    priority_score: res.priority_score
                });
                renderPostsFromMaxHeap();
            } catch (err) {
                showAlert(err.message, 'error');
            }
        });

        card.querySelector('.share-post-btn').addEventListener('click', () => {
            const shareText = `${post.title} (${post.community_name}) - MiniReddit`;
            if (navigator.clipboard) {
                navigator.clipboard.writeText(shareText).catch(() => {});
            }
            showAlert('Post link/summary copied for sharing!', 'info');
        });

        const delBtn = card.querySelector('.delete-post-btn');
        if (delBtn) {
            delBtn.addEventListener('click', async () => {
                if (!confirm('Delete this post?')) return;
                try {
                    await apiFetch(`/api/posts/${post.id}`, { method: 'DELETE' });
                    feedMaxHeap.removeById(post.id);
                    showAlert('Post deleted.', 'success');
                    renderPostsFromMaxHeap();
                    loadRecommendations();
                    loadTrendingHashtags();
                } catch (err) {
                    showAlert(err.message, 'error');
                }
            });
        }

        const commentsBox = card.querySelector('.comments-box');
        const commentsListEl = card.querySelector('.comments-list');
        const toggleBtn = card.querySelector('.toggle-comments-btn');
        const commentForm = card.querySelector('.comment-form');
        const commentInput = commentForm.querySelector('input');

        toggleBtn.addEventListener('click', async () => {
            const isOpen = commentsBox.classList.toggle('open');
            openCommentsPostId = isOpen ? post.id : null;
            if (isOpen) {
                await loadCommentsForPost(post.id, commentsListEl);
            }
        });

        commentForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const content = commentInput.value.trim();
            if (!content) return;

            try {
                const res = await apiFetch(`/api/posts/${post.id}/comments`, {
                    method: 'POST',
                    body: JSON.stringify({ content })
                });
                openCommentsPostId = post.id;
                feedMaxHeap.updatePost(post.id, {
                    comment_count: res.comment_count,
                    priority_score: res.priority_score
                });
                recordHistory(currentFeedFilter.type === 'joined' ? 'my-feed' : 'home', 'Action: Commented on Post #' + post.id, currentFeedFilter, `Priority updated to ${res.priority_score}`);
                renderPostsFromMaxHeap();
                loadRecommendations();
            } catch (err) {
                showAlert(err.message, 'error');
            }
        });

        return card;
    }

    async function loadCommentsForPost(postId, containerEl) {
        try {
            const data = await apiFetch(`/api/posts/${postId}/comments`);
            containerEl.innerHTML = '';

            if (data.comments.length === 0) {
                containerEl.innerHTML = '<div style="font-size: 12px; color: #777; margin-bottom: 6px;">No comments yet. Be the first to reply!</div>';
                return;
            }

            for (let i = 0; i < data.comments.length; i++) {
                const cm = data.comments[i];
                const div = document.createElement('div');
                div.className = 'comment-item';
                div.innerHTML = `
                    <div class="comment-author">u/${escapeHtml(cm.username)} &bull; ${escapeHtml(formatTime(cm.created_at))}</div>
                    <div>${escapeHtml(cm.content)}</div>
                `;
                containerEl.appendChild(div);
            }
        } catch (err) {
            containerEl.innerHTML = '<div style="color: #dc3545;">Failed to load comments.</div>';
        }
    }

    // ---------------------------------------------------------
    // SEARCH & TRENDING HASHTAGS
    // ---------------------------------------------------------
    async function performPostSearch(rawTag) {
        const query = rawTag.trim();
        if (!query) return;

        try {
            const data = await apiFetch('/api/posts/search?tag=' + encodeURIComponent(query));
            currentFeedFilter = {
                type: 'search',
                communityId: null,
                communityName: null,
                searchTag: data.searchedTag
            };

            navigateTo('home', 'Search: ' + data.searchedTag, true);
            feedHeadingEl.textContent = 'Search Results: ' + data.searchedTag;
            feedSubheadingEl.textContent = `Found ${data.posts.length} matching post(s)`;
            resetFeedBtn.style.display = 'inline-block';

            feedMaxHeap.clear();
            for (let i = 0; i < data.posts.length; i++) {
                feedMaxHeap.insert(data.posts[i]);
            }

            if (data.posts.length === 0) {
                postsContainerEl.innerHTML = `
                    <div class="card" style="text-align: center; color: #666;">
                        No posts found matching <strong>${escapeHtml(data.searchedTag)}</strong>.
                    </div>
                `;
            } else {
                renderPostsFromMaxHeap();
            }
        } catch (err) {
            showAlert(err.message, 'error');
        }
    }

    hashtagSearchForm.addEventListener('submit', (e) => {
        e.preventDefault();
        performPostSearch(hashtagSearchInput.value);
    });

    async function loadTrendingHashtags() {
        try {
            const data = await apiFetch('/api/hashtags/trending');
            trendingHashtagsListEl.innerHTML = '';

            if (data.hashtags.length === 0) {
                trendingHashtagsListEl.innerHTML = '<span style="font-size: 12px; color: #777;">No hashtags yet.</span>';
                return;
            }

            for (let i = 0; i < data.hashtags.length; i++) {
                const entry = data.hashtags[i];
                const row = document.createElement('div');
                row.className = 'trending-tag-row';
                row.innerHTML = `
                    <span><strong>${escapeHtml(entry.hashtag)}</strong></span>
                    <span style="font-size: 12px; color: #666;">${entry.count} post(s)</span>
                `;
                row.addEventListener('click', () => {
                    hashtagSearchInput.value = entry.hashtag;
                    performPostSearch(entry.hashtag);
                });
                trendingHashtagsListEl.appendChild(row);
            }
        } catch (err) {
            console.error(err);
        }
    }

    // ---------------------------------------------------------
    // CREATE POST MODAL
    // ---------------------------------------------------------
    function openPostModal() {
        createPostModal.classList.add('open');
    }

    function closePostModal() {
        createPostModal.classList.remove('open');
    }

    openCreatePostBtn.addEventListener('click', openPostModal);
    feedCreatePostBtn.addEventListener('click', openPostModal);
    closePostModalBtn.addEventListener('click', closePostModal);
    cancelPostModalBtn.addEventListener('click', closePostModal);

    createPostForm.addEventListener('submit', async (e) => {
        e.preventDefault();

        const communityId = postCommunitySelect.value;
        const title = document.getElementById('post-title-input').value.trim();
        const description = document.getElementById('post-desc-input').value.trim();
        const hashtags = document.getElementById('post-hashtags-input').value.trim();

        try {
            const res = await apiFetch('/api/posts', {
                method: 'POST',
                body: JSON.stringify({
                    community_id: communityId,
                    title,
                    description,
                    hashtags
                })
            });

            feedMaxHeap.insert(res.post);
            createPostForm.reset();
            closePostModal();

            currentFeedFilter = { type: 'all', communityId: null, communityName: null, searchTag: null };
            navigateTo('home', 'Created Post: ' + res.post.title, true);
            feedHeadingEl.textContent = 'Home Feed';
            feedSubheadingEl.textContent = currentSortMode === 'popular'
                ? 'Popular feed: Ranked by Max-Heap Priority (Likes + Comments)'
                : 'New feed: Showing newest posts first';
            resetFeedBtn.style.display = 'none';

            renderPostsFromMaxHeap();
            loadRecommendations();
            loadTrendingHashtags();
            showAlert('Post published and inserted into Max-Heap!', 'success');
        } catch (err) {
            showAlert(err.message, 'error');
        }
    });

    // ---------------------------------------------------------
    // 1. GRAPH (ADJACENCY LIST) - COMMUNITIES
    // ---------------------------------------------------------
    async function loadCommunities() {
        try {
            const data = await apiFetch('/api/communities');
            allCommunities = data.communities;

            // Populate client Graph from server Adjacency List
            socialGraph.clear();
            const adj = data.adjacencyList || {};
            for (const vertex in adj) {
                socialGraph.addVertex(vertex);
                for (let i = 0; i < adj[vertex].length; i++) {
                    socialGraph.addEdge(vertex, adj[vertex][i]);
                }
            }

            postCommunitySelect.innerHTML = '';
            for (let i = 0; i < allCommunities.length; i++) {
                const c = allCommunities[i];
                const opt = document.createElement('option');
                opt.value = c.id;
                opt.textContent = c.name;
                postCommunitySelect.appendChild(opt);
            }

            renderCommunitiesPage();
            renderGraphAdjacencyList();
            renderSidebarCommunities();
        } catch (err) {
            console.error(err);
        }
    }

    function renderGraphAdjacencyList() {
        const adj = socialGraph.getAdjacencyList();
        let text = '';
        for (const vertex in adj) {
            const neighbors = adj[vertex].length ? `[ ${adj[vertex].join(', ')} ]` : '[]';
            text += `${vertex.padEnd(18)} -> ${neighbors}\n`;
        }
        graphAdjacencyViewEl.textContent = text || 'Graph is empty.';
    }

    function renderCommunitiesPage() {
        communitiesContainerEl.innerHTML = '';
        for (let i = 0; i < allCommunities.length; i++) {
            const comm = allCommunities[i];
            const isJoined = socialGraph.hasEdge(currentUser.username, comm.name);
            const memberDegree = socialGraph.getDegree(comm.name);

            const card = document.createElement('div');
            card.className = 'list-item-card';

            card.innerHTML = `
                <div>
                    <h3 style="font-size: 16px; color: #1c1c1c;">${escapeHtml(comm.name)}</h3>
                    <p style="font-size: 13px; color: #555; margin: 4px 0;">${escapeHtml(comm.description)}</p>
                    <div style="font-size: 12px; color: #777;">
                        ${memberDegree} member(s) (Graph Degree) &bull; ${comm.post_count} post(s)
                    </div>
                </div>
                <div style="display: flex; gap: 6px; flex-shrink: 0;">
                    <button class="btn btn-sm view-comm-posts-btn">View Posts</button>
                    ${isJoined
                        ? '<button class="btn btn-sm btn-secondary leave-comm-btn">Leave</button>'
                        : '<button class="btn btn-sm btn-primary join-comm-btn">Join</button>'
                    }
                </div>
            `;

            card.querySelector('.view-comm-posts-btn').addEventListener('click', () => {
                currentFeedFilter = {
                    type: 'community',
                    communityId: comm.id,
                    communityName: comm.name,
                    searchTag: null
                };
                navigateTo('home', 'Community: ' + comm.name, true);
                loadPosts();
            });

            const joinBtn = card.querySelector('.join-comm-btn');
            if (joinBtn) {
                joinBtn.addEventListener('click', () => joinCommunity(comm.id, comm.name));
            }

            const leaveBtn = card.querySelector('.leave-comm-btn');
            if (leaveBtn) {
                leaveBtn.addEventListener('click', () => leaveCommunity(comm.id, comm.name));
            }

            communitiesContainerEl.appendChild(card);
        }
    }

    function renderSidebarCommunities() {
        joinedCommunitiesSidebarEl.innerHTML = '';
        suggestedCommunitiesListEl.innerHTML = '';

        const joined = allCommunities.filter((c) => socialGraph.hasEdge(currentUser.username, c.name));
        const notJoined = allCommunities.filter((c) => !socialGraph.hasEdge(currentUser.username, c.name));

        if (joined.length === 0) {
            joinedCommunitiesSidebarEl.innerHTML = '<span style="font-size: 12px; color: #777;">No communities joined yet.</span>';
        } else {
            for (let i = 0; i < joined.length; i++) {
                const c = joined[i];
                const div = document.createElement('div');
                div.className = 'quick-comm-item';
                div.textContent = c.name;
                div.addEventListener('click', () => {
                    currentFeedFilter = {
                        type: 'community',
                        communityId: c.id,
                        communityName: c.name,
                        searchTag: null
                    };
                    navigateTo('home', 'Community: ' + c.name, true);
                    loadPosts();
                });
                joinedCommunitiesSidebarEl.appendChild(div);
            }
        }

        if (notJoined.length === 0) {
            suggestedCommunitiesListEl.innerHTML = '<span style="font-size: 12px; color: #777;">You joined all communities!</span>';
        } else {
            for (let i = 0; i < notJoined.length; i++) {
                const c = notJoined[i];
                const row = document.createElement('div');
                row.className = 'suggestion-row';
                row.innerHTML = `
                    <div>
                        <div style="font-weight: bold; font-size: 13px;">${escapeHtml(c.name)}</div>
                        <div style="font-size: 11px; color: #777;">${socialGraph.getDegree(c.name)} members</div>
                    </div>
                    <button class="btn btn-sm btn-primary">Join</button>
                `;
                row.querySelector('button').addEventListener('click', () => joinCommunity(c.id, c.name));
                suggestedCommunitiesListEl.appendChild(row);
            }
        }
    }

    async function joinCommunity(communityId, communityName) {
        try {
            const res = await apiFetch(`/api/communities/${communityId}/join`, { method: 'POST' });
            socialGraph.addEdge(currentUser.username, communityName);
            recordHistory('communities', 'Action: Joined ' + communityName, currentFeedFilter, 'Added Graph Edge');
            showAlert(res.message, 'success');
            await loadCommunities();
            await loadNotifications();
        } catch (err) {
            showAlert(err.message, 'error');
        }
    }

    async function leaveCommunity(communityId, communityName) {
        try {
            const res = await apiFetch(`/api/communities/${communityId}/leave`, { method: 'POST' });
            socialGraph.removeEdge(currentUser.username, communityName);
            recordHistory('communities', 'Action: Left ' + communityName, currentFeedFilter, 'Removed Graph Edge');
            showAlert(res.message, 'info');
            await loadCommunities();
        } catch (err) {
            showAlert(err.message, 'error');
        }
    }

    // ---------------------------------------------------------
    // 3. QUEUE (FIFO) - MESSAGES & NOTIFICATIONS
    // ---------------------------------------------------------
    async function loadNotifications() {
        try {
            const data = await apiFetch('/api/notifications');

            // Populate client FIFO Queue in arrival order
            inboxQueue.clear();
            for (let i = 0; i < data.notifications.length; i++) {
                inboxQueue.enqueue(data.notifications[i]);
            }

            // Populate recipient dropdown for direct messages
            msgRecipientSelect.innerHTML = '';
            if (data.recipients && data.recipients.length > 0) {
                for (let i = 0; i < data.recipients.length; i++) {
                    const u = data.recipients[i];
                    const opt = document.createElement('option');
                    opt.value = u.username;
                    opt.textContent = 'To: u/' + u.username;
                    msgRecipientSelect.appendChild(opt);
                }
            } else {
                const opt = document.createElement('option');
                opt.value = '';
                opt.textContent = 'No other users';
                msgRecipientSelect.appendChild(opt);
            }

            renderNotifications();
        } catch (err) {
            console.error(err);
        }
    }

    function renderNotifications() {
        const items = inboxQueue.getElements();
        const unreadCount = items.filter((n) => !n.is_read).length;

        topNotifCountEl.textContent = unreadCount;
        sideNotifCountEl.textContent = items.length;

        notificationsContainerEl.innerHTML = '';

        if (items.length === 0) {
            notificationsContainerEl.innerHTML = '<div class="card" style="color: #777;">Your FIFO Queue is empty. No pending messages or notifications.</div>';
            return;
        }

        for (let i = 0; i < items.length; i++) {
            const notif = items[i];
            const isFront = i === 0;
            const card = document.createElement('div');
            card.className = `notif-card ${notif.is_read ? 'read' : ''}`;
            if (isFront) {
                card.style.borderLeftColor = '#ff4500';
            }

            card.innerHTML = `
                <div>
                    <div style="margin-bottom: 4px;">
                        <span class="priority-badge ${isFront ? 'p2' : 'p1'}">${isFront ? 'FRONT (Oldest - Next to Dequeue)' : 'Queue Index [' + i + ']'}</span>
                        <span style="font-size: 11px; color: #777;">Type: ${escapeHtml(notif.type)} &bull; ${escapeHtml(formatTime(notif.created_at))}</span>
                    </div>
                    <div style="font-size: 14px; color: #1c1c1c;">${escapeHtml(notif.message)}</div>
                </div>
                <div>
                    ${notif.is_read
                        ? '<span style="font-size: 12px; color: #666;">Read</span>'
                        : '<button class="btn btn-sm btn-primary mark-read-btn">Mark Read</button>'
                    }
                </div>
            `;

            const readBtn = card.querySelector('.mark-read-btn');
            if (readBtn) {
                readBtn.addEventListener('click', async () => {
                    try {
                        await apiFetch(`/api/notifications/${notif.id}/read`, { method: 'PUT' });
                        inboxQueue.markAsRead(notif.id);
                        renderNotifications();
                    } catch (err) {
                        showAlert(err.message, 'error');
                    }
                });
            }

            notificationsContainerEl.appendChild(card);
        }
    }

    processNextNotifBtn.addEventListener('click', async () => {
        if (inboxQueue.isEmpty()) {
            showAlert('Queue is empty! Nothing to dequeue.', 'info');
            return;
        }

        try {
            const res = await apiFetch('/api/notifications/dequeue', { method: 'POST' });
            inboxQueue.dequeue();
            renderNotifications();
            showAlert(`Dequeued oldest item (FIFO): "${res.dequeued.message}"`, 'success');
        } catch (err) {
            showAlert(err.message, 'error');
        }
    });

    sendMessageForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const recipient = msgRecipientSelect.value;
        const message = msgTextInput.value.trim();
        if (!recipient || !message) return;

        try {
            const res = await apiFetch('/api/messages', {
                method: 'POST',
                body: JSON.stringify({ recipient, message })
            });
            msgTextInput.value = '';
            recordHistory('notifications', 'Action: Sent Message to u/' + recipient, currentFeedFilter, 'Enqueued to FIFO Queue');
            showAlert(res.message, 'success');
        } catch (err) {
            showAlert(err.message, 'error');
        }
    });

    // ---------------------------------------------------------
    // SPACES / LIVE DISCUSSION
    // ---------------------------------------------------------
    async function loadSpaces() {
        try {
            const data = await apiFetch('/api/spaces');
            spacesContainerEl.innerHTML = '';

            if (data.spaces.length === 0) {
                spacesContainerEl.innerHTML = '<div class="card">No Spaces available right now.</div>';
                return;
            }

            for (let i = 0; i < data.spaces.length; i++) {
                const space = data.spaces[i];
                const card = document.createElement('div');
                card.className = 'card';

                const chipsHtml = space.participants.length > 0
                    ? space.participants.map((u) => `<span class="participant-chip">u/${escapeHtml(u)}</span>`).join('')
                    : '<span style="font-size: 12px; color: #777;">No participants yet.</span>';

                card.innerHTML = `
                    <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;">
                        <div>
                            <h3 style="font-size: 16px; color: #1c1c1c;">${escapeHtml(space.name)}</h3>
                            <div style="font-size: 12px; color: #666; margin-top: 2px;">
                                Hosted by <strong>u/${escapeHtml(space.host_name)}</strong> &bull;
                                <strong>${space.participant_count}</strong> participant(s)
                            </div>
                            <p style="font-size: 13px; color: #333; margin-top: 6px;">${escapeHtml(space.description)}</p>
                        </div>
                        <div style="display: flex; gap: 6px; flex-shrink: 0;">
                            <button class="btn btn-sm btn-primary join-space-btn">Join Space</button>
                            ${space.is_participant
                                ? '<button class="btn btn-sm btn-danger leave-space-btn">Leave</button>'
                                : ''
                            }
                        </div>
                    </div>
                    <div style="margin-top: 10px; padding-top: 8px; border-top: 1px solid #eeeeee;">
                        <div style="font-size: 12px; font-weight: bold; color: #555;">Active Participants:</div>
                        <div class="participant-chips">${chipsHtml}</div>
                    </div>
                `;

                card.querySelector('.join-space-btn').addEventListener('click', async () => {
                    try {
                        const res = await apiFetch(`/api/spaces/${space.id}/join`, { method: 'POST' });
                        showAlert(res.message, 'success');
                        loadSpaces();
                    } catch (err) {
                        showAlert(err.message, 'error');
                    }
                });

                const leaveBtn = card.querySelector('.leave-space-btn');
                if (leaveBtn) {
                    leaveBtn.addEventListener('click', async () => {
                        try {
                            const res = await apiFetch(`/api/spaces/${space.id}/leave`, { method: 'POST' });
                            showAlert(res.message, 'info');
                            loadSpaces();
                        } catch (err) {
                            showAlert(err.message, 'error');
                        }
                    });
                }

                spacesContainerEl.appendChild(card);
            }
        } catch (err) {
            showAlert(err.message, 'error');
        }
    }

    // ---------------------------------------------------------
    // NAVIGATION EVENTS
    // ---------------------------------------------------------
    sideNavBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
            const view = btn.getAttribute('data-view');
            if (view === 'home') {
                currentFeedFilter = { type: 'all', communityId: null, communityName: null, searchTag: null };
                navigateTo('home', 'Home Feed', true);
                loadPosts();
            } else if (view === 'my-feed') {
                currentFeedFilter = { type: 'joined', communityId: null, communityName: null, searchTag: null };
                navigateTo('my-feed', 'My Communities Feed', true);
                loadPosts();
            } else if (view === 'communities') {
                navigateTo('communities', 'Communities (Graph)', true);
                loadCommunities();
            } else if (view === 'notifications') {
                navigateTo('notifications', 'Messages & Notifications (Queue)', true);
                loadNotifications();
            } else if (view === 'spaces') {
                navigateTo('spaces', 'Live Spaces', true);
                loadSpaces();
            } else if (view === 'history') {
                navigateTo('history', 'Navigation History (Stack)', true);
            }
        });
    });

    topNotifBtn.addEventListener('click', () => {
        navigateTo('notifications', 'Messages & Notifications (Queue)', true);
        loadNotifications();
    });

    document.getElementById('brand-home-btn').addEventListener('click', () => {
        currentFeedFilter = { type: 'all', communityId: null, communityName: null, searchTag: null };
        navigateTo('home', 'Home Feed', true);
        loadPosts();
    });

    sortNewBtn.addEventListener('click', () => {
        currentSortMode = 'new';
        updateSortButtonsUI();
        if (currentFeedFilter.searchTag) {
            renderPostsFromMaxHeap();
        } else {
            loadPosts();
        }
    });

    sortPopularBtn.addEventListener('click', () => {
        currentSortMode = 'popular';
        updateSortButtonsUI();
        if (currentFeedFilter.searchTag) {
            renderPostsFromMaxHeap();
        } else {
            loadPosts();
        }
    });

    resetFeedBtn.addEventListener('click', () => {
        currentFeedFilter = { type: 'all', communityId: null, communityName: null, searchTag: null };
        hashtagSearchInput.value = '';
        navigateTo('home', 'Home Feed', true);
        loadPosts();
    });

    // ---------------------------------------------------------
    // INITIAL APP LOAD
    // ---------------------------------------------------------
    async function init() {
        await verifySession();
        // Push initial root screen to LIFO Navigation Stack
        recordHistory('home', 'Home Feed (Initial)', currentFeedFilter);

        await Promise.all([
            loadCommunities(),
            loadPosts(),
            loadTrendingHashtags(),
            loadNotifications(),
            loadSpaces()
        ]);
    }

    init();
});
