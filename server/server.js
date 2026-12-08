/**
 * server.js - Main Express.js Backend for Mini-Reddit
 * Aligned with Technical Paper: "Data Structure Analysis of Reddit"
 * Implements the exact four Data Structures alongside SQLite:
 *   1. Graph (Adjacency List)        -> User and Community Relationships
 *   2. Max-Heap / Priority Queue     -> Home Feed and Post Recommendations
 *   3. Queue (FIFO)                  -> Messages and Notifications
 *   4. Stack (LIFO)                  -> Navigation and Action History (js/stack.js)
 */

const path = require('path');
const express = require('express');
const { dbRun, dbGet, dbAll, initializeDatabase } = require('./database');
const { hashPassword, verifyPassword, createToken, createAuthMiddleware } = require('./auth');

// Import the paper-aligned custom Data Structures
const Graph = require('../js/graph');
const MaxHeap = require('../js/maxHeap');
const Queue = require('../js/queue');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
// Serve static frontend files from Mini-Reddit root
app.use(express.static(path.join(__dirname, '..')));

const { requireAuth, requireAdmin } = createAuthMiddleware(dbGet);

// -------------------------------------------------------------
// IN-MEMORY CUSTOM DATA STRUCTURE INSTANCES
// -------------------------------------------------------------
const socialGraph = new Graph();       // 1. Graph (Adjacency List)
const feedMaxHeap = new MaxHeap();     // 2. Max-Heap / Priority Queue
const notificationQueue = new Queue(); // 3. Queue (FIFO)

/**
 * Helper: Calculates Post Priority using engagement formula:
 * Post Priority = Total Likes + Total Comments
 */
function calculatePostPriority(likes, comments) {
    return (Number(likes) || 0) + (Number(comments) || 0);
}

/**
 * Helper: Extracts unique normalized hashtags (e.g., "#ai") from text strings.
 */
function extractHashtags(title, description, hashtagsInput) {
    const combined = `${hashtagsInput || ''} ${title || ''} ${description || ''}`;
    const matches = combined.match(/#[a-zA-Z0-9_]+/g) || [];
    const seen = [];

    for (let i = 0; i < matches.length; i++) {
        const tag = matches[i].toLowerCase();
        if (!seen.includes(tag)) {
            seen.push(tag);
        }
    }
    return seen;
}

/**
 * Helper: Enqueues a new message or notification into SQLite and the FIFO Queue.
 */
async function createAndEnqueueNotification(userId, type, message, priority = 1) {
    const result = await dbRun(
        'INSERT INTO notifications (user_id, type, message, priority) VALUES (?, ?, ?, ?)',
        [userId, type, message, priority]
    );

    const newNotif = await dbGet('SELECT * FROM notifications WHERE id = ?', [result.lastID]);
    if (newNotif) {
        notificationQueue.enqueue(newNotif);
    }
    return newNotif;
}

/**
 * Helper: Checks text for "@username" mentions and enqueues a notification.
 */
async function processMentions(text, authorUsername, contextLabel) {
    const mentions = text.match(/@([a-zA-Z0-9_]+)/g) || [];
    const notifiedUsers = [];

    for (let i = 0; i < mentions.length; i++) {
        const targetUsername = mentions[i].slice(1);
        if (targetUsername === authorUsername || notifiedUsers.includes(targetUsername)) {
            continue;
        }
        const targetUser = await dbGet('SELECT id, username FROM users WHERE username = ?', [targetUsername]);
        if (targetUser) {
            notifiedUsers.push(targetUsername);
            await createAndEnqueueNotification(
                targetUser.id,
                'mention',
                `u/${authorUsername} mentioned you in ${contextLabel}`,
                3
            );
        }
    }
}

/**
 * Loads all saved SQLite records into the Data Structures on startup
 * (or after cascading admin deletes).
 */
async function loadDataStructuresFromDB() {
    // 1. Load Users, Communities, and Memberships into Graph (Adjacency List)
    socialGraph.clear();
    const allUsers = await dbAll('SELECT username FROM users');
    for (let i = 0; i < allUsers.length; i++) {
        socialGraph.addVertex(allUsers[i].username);
    }
    const allCommunities = await dbAll('SELECT name FROM communities');
    for (let i = 0; i < allCommunities.length; i++) {
        socialGraph.addVertex(allCommunities[i].name);
    }
    const memberships = await dbAll(`
        SELECT u.username, c.name AS community_name
        FROM community_members cm
        JOIN users u ON cm.user_id = u.id
        JOIN communities c ON cm.community_id = c.id
    `);
    for (let i = 0; i < memberships.length; i++) {
        socialGraph.addEdge(memberships[i].username, memberships[i].community_name);
    }

    // 2. Load Posts into Max-Heap (Priority = Total Likes + Total Comments)
    feedMaxHeap.clear();
    const posts = await dbAll(`
        SELECT p.*, u.username, c.name AS community_name,
               (SELECT COUNT(*) FROM comments cm WHERE cm.post_id = p.id) AS comment_count
        FROM posts p
        JOIN users u ON p.user_id = u.id
        JOIN communities c ON p.community_id = c.id
        ORDER BY p.id ASC
    `);
    for (let i = 0; i < posts.length; i++) {
        posts[i].priority_score = calculatePostPriority(posts[i].upvotes, posts[i].comment_count);
        feedMaxHeap.insert(posts[i]);
    }

    // 3. Load Notifications / Messages into FIFO Queue in arrival order (id ASC)
    notificationQueue.clear();
    const notifications = await dbAll('SELECT * FROM notifications ORDER BY id ASC');
    for (let i = 0; i < notifications.length; i++) {
        notificationQueue.enqueue(notifications[i]);
    }

    const graphStats = socialGraph.getStats();
    console.log(
        `Data Structures loaded -> Graph: ${graphStats.verticesCount} vertices / ${graphStats.edgesCount} edges | ` +
        `MaxHeap: ${feedMaxHeap.size()} posts | Queue: ${notificationQueue.size()} notifications`
    );
}

// =============================================================
// AUTHENTICATION ROUTES
// =============================================================

app.post('/api/auth/register', async (req, res) => {
    try {
        const username = req.body.username ? req.body.username.trim() : '';
        const email = req.body.email ? req.body.email.trim().toLowerCase() : '';
        const password = req.body.password || '';

        if (!username || !email || !password) {
            return res.status(400).json({ error: 'Username, email, and password are required.' });
        }
        if (username.length < 3 || password.length < 4) {
            return res.status(400).json({ error: 'Username must be >= 3 chars and password >= 4 chars.' });
        }

        const existing = await dbGet(
            'SELECT id FROM users WHERE username = ? OR email = ?',
            [username, email]
        );
        if (existing) {
            return res.status(409).json({ error: 'Username or email already exists.' });
        }

        const hashed = hashPassword(password);
        const result = await dbRun(
            'INSERT INTO users (username, email, password_hash, role) VALUES (?, ?, ?, ?)',
            [username, email, hashed, 'user']
        );

        const newUser = await dbGet(
            'SELECT id, username, email, role, is_active FROM users WHERE id = ?',
            [result.lastID]
        );

        // Add new user vertex to the Graph
        socialGraph.addVertex(newUser.username);

        // Enqueue welcome notification into FIFO Queue
        await createAndEnqueueNotification(
            newUser.id,
            'community',
            'Welcome to Mini-Reddit! Join communities, explore Top-K posts, and chat in Spaces.',
            1
        );

        const token = createToken(newUser);
        return res.status(201).json({ token, user: newUser });
    } catch (err) {
        return res.status(500).json({ error: 'Registration failed: ' + err.message });
    }
});

app.post('/api/auth/login', async (req, res) => {
    try {
        const identifier = req.body.identifier ? req.body.identifier.trim() : '';
        const password = req.body.password || '';
        const requireAdminRole = Boolean(req.body.adminOnly);

        if (!identifier || !password) {
            return res.status(400).json({ error: 'Username/email and password are required.' });
        }

        const user = await dbGet(
            'SELECT * FROM users WHERE username = ? OR email = ?',
            [identifier, identifier.toLowerCase()]
        );

        if (!user || !verifyPassword(password, user.password_hash)) {
            return res.status(401).json({ error: 'Invalid username/email or password.' });
        }

        if (user.is_active === 0) {
            return res.status(403).json({ error: 'Your account has been deactivated by an administrator.' });
        }

        if (requireAdminRole && user.role !== 'admin') {
            return res.status(403).json({ error: 'Access denied. Only administrators can log in here.' });
        }

        const safeUser = {
            id: user.id,
            username: user.username,
            email: user.email,
            role: user.role,
            is_active: user.is_active
        };
        const token = createToken(safeUser);
        return res.json({ token, user: safeUser });
    } catch (err) {
        return res.status(500).json({ error: 'Login failed: ' + err.message });
    }
});

app.get('/api/auth/me', requireAuth, (req, res) => {
    res.json({ user: req.user });
});

// =============================================================
// POSTS, HOME FEED & RECOMMENDATIONS (MAX-HEAP / PRIORITY QUEUE)
// =============================================================

app.get('/api/posts', requireAuth, (req, res) => {
    try {
        const communityId = req.query.community_id ? Number(req.query.community_id) : null;
        const feedMode = req.query.mode || 'all'; // 'all' or 'joined'
        const sortMode = req.query.sort === 'popular' ? 'popular' : 'new';

        // Use Max-Heap for Popular (ranked Priority 1, 2, 3...) or Newest-first view
        let posts = feedMaxHeap.getPostsByMode(sortMode);

        if (communityId) {
            posts = posts.filter((p) => Number(p.community_id) === communityId);
        } else if (feedMode === 'joined') {
            // Query the Graph Adjacency List for communities connected to the user
            const joinedCommunities = socialGraph.getNeighbors(req.user.username);
            posts = posts.filter((p) => joinedCommunities.includes(p.community_name));
        }

        res.json({ posts, totalInHeap: feedMaxHeap.size() });
    } catch (err) {
        res.status(500).json({ error: 'Failed to load posts: ' + err.message });
    }
});

// Top-K Post Recommendations using Max-Heap O(K log n)
app.get('/api/posts/recommendations', requireAuth, (req, res) => {
    const k = Math.min(Number(req.query.k) || 3, 10);
    const recommended = feedMaxHeap.extractTopK(k);
    res.json({ recommendations: recommended });
});

// Search Posts by Hashtag or Keyword
app.get('/api/posts/search', requireAuth, (req, res) => {
    const queryText = req.query.tag ? req.query.tag.trim().toLowerCase() : '';
    if (!queryText) {
        return res.status(400).json({ error: 'Please enter a hashtag or keyword to search.' });
    }

    const allPosts = feedMaxHeap.getSortedPosts();
    const matchingPosts = allPosts.filter((p) => {
        const tags = (p.hashtags || '').toLowerCase();
        const title = (p.title || '').toLowerCase();
        const desc = (p.description || '').toLowerCase();
        return tags.includes(queryText) || title.includes(queryText) || desc.includes(queryText);
    });

    res.json({
        searchedTag: queryText,
        posts: matchingPosts
    });
});

// Trending Hashtags summary
app.get('/api/hashtags/trending', requireAuth, (req, res) => {
    const allPosts = feedMaxHeap.getNewestPosts();
    const counts = {};

    for (let i = 0; i < allPosts.length; i++) {
        const matches = (allPosts[i].hashtags || '').match(/#[a-zA-Z0-9_]+/g) || [];
        for (let j = 0; j < matches.length; j++) {
            const tag = matches[j].toLowerCase();
            counts[tag] = (counts[tag] || 0) + 1;
        }
    }

    const list = Object.keys(counts).map((tag) => ({ hashtag: tag, count: counts[tag] }));
    list.sort((a, b) => b.count - a.count);
    res.json({ hashtags: list.slice(0, 8) });
});

// Create Post -> SQLite + MaxHeap.insert()
app.post('/api/posts', requireAuth, async (req, res) => {
    try {
        const title = req.body.title ? req.body.title.trim() : '';
        const description = req.body.description ? req.body.description.trim() : '';
        const communityId = Number(req.body.community_id);
        const hashtagsInput = req.body.hashtags ? req.body.hashtags.trim() : '';

        if (!title || !description || !communityId) {
            return res.status(400).json({ error: 'Title, description, and community are required.' });
        }

        const community = await dbGet('SELECT * FROM communities WHERE id = ?', [communityId]);
        if (!community) {
            return res.status(404).json({ error: 'Selected community does not exist.' });
        }

        const extractedTags = extractHashtags(title, description, hashtagsInput);
        const formattedHashtags = extractedTags.join(' ');

        const result = await dbRun(
            'INSERT INTO posts (user_id, community_id, title, description, hashtags, priority_score) VALUES (?, ?, ?, ?, ?, 0)',
            [req.user.id, communityId, title, description, formattedHashtags]
        );
        const postId = result.lastID;

        for (let i = 0; i < extractedTags.length; i++) {
            await dbRun(
                'INSERT OR IGNORE INTO hashtags (tag, post_id) VALUES (?, ?)',
                [extractedTags[i], postId]
            );
        }

        const fullPost = await dbGet(`
            SELECT p.*, u.username, c.name AS community_name, 0 AS comment_count
            FROM posts p
            JOIN users u ON p.user_id = u.id
            JOIN communities c ON p.community_id = c.id
            WHERE p.id = ?
        `, [postId]);
        fullPost.priority_score = 0;

        // Insert post into Max-Heap
        feedMaxHeap.insert(fullPost);

        // Process any @mentions (enqueues into FIFO Queue)
        await processMentions(title + ' ' + description, req.user.username, community.name);

        res.status(201).json({
            message: 'Post created and inserted into Max-Heap.',
            post: fullPost
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to create post: ' + err.message });
    }
});

// Upvote / Downvote Post -> Updates SQLite & Max-Heap priority_score
app.post('/api/posts/:id/vote', requireAuth, async (req, res) => {
    try {
        const postId = Number(req.params.id);
        const voteType = req.body.type;

        const post = await dbGet('SELECT * FROM posts WHERE id = ?', [postId]);
        if (!post) {
            return res.status(404).json({ error: 'Post not found.' });
        }

        if (voteType === 'up') {
            await dbRun('UPDATE posts SET upvotes = upvotes + 1 WHERE id = ?', [postId]);
            if (post.user_id !== req.user.id) {
                await createAndEnqueueNotification(
                    post.user_id,
                    'like',
                    `u/${req.user.username} liked your post "${post.title.slice(0, 40)}"`,
                    1
                );
            }
        } else if (voteType === 'down') {
            await dbRun('UPDATE posts SET downvotes = downvotes + 1 WHERE id = ?', [postId]);
        } else {
            return res.status(400).json({ error: 'Vote type must be "up" or "down".' });
        }

        const updated = await dbGet('SELECT upvotes, downvotes FROM posts WHERE id = ?', [postId]);
        const commentRow = await dbGet('SELECT COUNT(*) AS count FROM comments WHERE post_id = ?', [postId]);
        const commentCount = commentRow ? commentRow.count : 0;
        const priorityScore = calculatePostPriority(updated.upvotes, commentCount);

        await dbRun('UPDATE posts SET priority_score = ? WHERE id = ?', [priorityScore, postId]);
        feedMaxHeap.updatePost(postId, {
            upvotes: updated.upvotes,
            downvotes: updated.downvotes,
            comment_count: commentCount,
            priority_score: priorityScore
        });

        res.json({
            postId,
            upvotes: updated.upvotes,
            downvotes: updated.downvotes,
            comment_count: commentCount,
            priority_score: priorityScore
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to vote: ' + err.message });
    }
});

// Delete own post (or admin)
app.delete('/api/posts/:id', requireAuth, async (req, res) => {
    try {
        const postId = Number(req.params.id);
        const post = await dbGet('SELECT * FROM posts WHERE id = ?', [postId]);
        if (!post) {
            return res.status(404).json({ error: 'Post not found.' });
        }

        if (post.user_id !== req.user.id && req.user.role !== 'admin') {
            return res.status(403).json({ error: 'You can only delete your own posts.' });
        }

        await dbRun('DELETE FROM posts WHERE id = ?', [postId]);
        feedMaxHeap.removeById(postId);

        res.json({ message: 'Post deleted from SQLite and Max-Heap.' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to delete post: ' + err.message });
    }
});

// =============================================================
// COMMENTS ROUTES
// =============================================================

app.get('/api/posts/:id/comments', requireAuth, async (req, res) => {
    try {
        const postId = Number(req.params.id);
        const comments = await dbAll(`
            SELECT cm.*, u.username
            FROM comments cm
            JOIN users u ON cm.user_id = u.id
            WHERE cm.post_id = ?
            ORDER BY cm.id ASC
        `, [postId]);
        res.json({ comments });
    } catch (err) {
        res.status(500).json({ error: 'Failed to load comments: ' + err.message });
    }
});

app.post('/api/posts/:id/comments', requireAuth, async (req, res) => {
    try {
        const postId = Number(req.params.id);
        const content = req.body.content ? req.body.content.trim() : '';

        if (!content) {
            return res.status(400).json({ error: 'Comment content cannot be empty.' });
        }

        const post = await dbGet('SELECT * FROM posts WHERE id = ?', [postId]);
        if (!post) {
            return res.status(404).json({ error: 'Post not found.' });
        }

        const result = await dbRun(
            'INSERT INTO comments (post_id, user_id, content) VALUES (?, ?, ?)',
            [postId, req.user.id, content]
        );

        const countRow = await dbGet('SELECT COUNT(*) AS count FROM comments WHERE post_id = ?', [postId]);
        const commentCount = countRow ? countRow.count : 0;
        const priorityScore = calculatePostPriority(post.upvotes, commentCount);

        await dbRun('UPDATE posts SET priority_score = ? WHERE id = ?', [priorityScore, postId]);
        feedMaxHeap.updatePost(postId, {
            comment_count: commentCount,
            priority_score: priorityScore
        });

        if (post.user_id !== req.user.id) {
            await createAndEnqueueNotification(
                post.user_id,
                'reply',
                `u/${req.user.username} replied to your post: "${content.slice(0, 45)}"`,
                2
            );
        }

        await processMentions(content, req.user.username, `a comment on "${post.title.slice(0, 30)}"`);

        const createdComment = await dbGet(`
            SELECT cm.*, u.username
            FROM comments cm
            JOIN users u ON cm.user_id = u.id
            WHERE cm.id = ?
        `, [result.lastID]);

        res.status(201).json({
            comment: createdComment,
            comment_count: commentCount,
            priority_score: priorityScore
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to post comment: ' + err.message });
    }
});

// =============================================================
// COMMUNITIES ROUTES (GRAPH - ADJACENCY LIST)
// =============================================================

app.get('/api/communities', requireAuth, async (req, res) => {
    try {
        const communities = await dbAll(`
            SELECT c.*,
                   (SELECT COUNT(*) FROM posts p WHERE p.community_id = c.id) AS post_count
            FROM communities c
            ORDER BY c.id ASC
        `);

        // Enrich communities with live Graph degree & membership edge status
        const enriched = communities.map((comm) => ({
            ...comm,
            member_count: socialGraph.getDegree(comm.name),
            is_member: socialGraph.hasEdge(req.user.username, comm.name) ? 1 : 0
        }));

        res.json({
            communities: enriched,
            userNeighbors: socialGraph.getNeighbors(req.user.username),
            adjacencyList: socialGraph.getAdjacencyList(),
            graphStats: socialGraph.getStats()
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to load communities: ' + err.message });
    }
});

app.post('/api/communities/:id/join', requireAuth, async (req, res) => {
    try {
        const communityId = Number(req.params.id);
        const community = await dbGet('SELECT * FROM communities WHERE id = ?', [communityId]);
        if (!community) {
            return res.status(404).json({ error: 'Community not found.' });
        }

        // Prevent duplicate edge using Graph
        if (socialGraph.hasEdge(req.user.username, community.name)) {
            return res.status(400).json({ error: `You have already joined ${community.name}.` });
        }

        await dbRun(
            'INSERT INTO community_members (community_id, user_id) VALUES (?, ?)',
            [communityId, req.user.id]
        );

        // Add undirected edge in the Graph Adjacency List
        socialGraph.addEdge(req.user.username, community.name);

        // Enqueue notification in FIFO Queue
        await createAndEnqueueNotification(
            req.user.id,
            'community',
            `Community update: You joined ${community.name}.`,
            1
        );

        res.json({
            message: `Joined ${community.name}! Edge added to Graph.`,
            adjacencyList: socialGraph.getAdjacencyList()
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to join community: ' + err.message });
    }
});

app.post('/api/communities/:id/leave', requireAuth, async (req, res) => {
    try {
        const communityId = Number(req.params.id);
        const community = await dbGet('SELECT * FROM communities WHERE id = ?', [communityId]);
        if (!community) {
            return res.status(404).json({ error: 'Community not found.' });
        }

        await dbRun(
            'DELETE FROM community_members WHERE community_id = ? AND user_id = ?',
            [communityId, req.user.id]
        );

        // Remove undirected edge from the Graph Adjacency List
        socialGraph.removeEdge(req.user.username, community.name);

        res.json({
            message: `Left ${community.name}. Edge removed from Graph.`,
            adjacencyList: socialGraph.getAdjacencyList()
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to leave community: ' + err.message });
    }
});

// =============================================================
// MESSAGES & NOTIFICATIONS ROUTES (FIFO QUEUE)
// =============================================================

app.get('/api/notifications', requireAuth, async (req, res) => {
    try {
        // Retrieve notifications in FIFO arrival order from the Queue
        const allItems = notificationQueue.getElements();
        const userItems = allItems.filter((n) => Number(n.user_id) === Number(req.user.id));

        const users = await dbAll('SELECT id, username FROM users WHERE is_active = 1 ORDER BY username ASC');

        res.json({
            notifications: userItems,
            frontItem: userItems.length > 0 ? userItems[0] : null,
            recipients: users.filter((u) => u.id !== req.user.id)
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to load notifications: ' + err.message });
    }
});

// Send / Enqueue a direct message to another user (FIFO Queue)
app.post('/api/messages', requireAuth, async (req, res) => {
    try {
        const recipientUsername = req.body.recipient ? req.body.recipient.trim() : '';
        const text = req.body.message ? req.body.message.trim() : '';

        if (!recipientUsername || !text) {
            return res.status(400).json({ error: 'Recipient and message text are required.' });
        }

        const recipient = await dbGet('SELECT id, username FROM users WHERE username = ?', [recipientUsername]);
        if (!recipient) {
            return res.status(404).json({ error: 'Recipient user not found.' });
        }

        const saved = await createAndEnqueueNotification(
            recipient.id,
            'message',
            `Message from u/${req.user.username}: ${text}`,
            1
        );

        res.status(201).json({
            message: `Message enqueued for u/${recipient.username}!`,
            notification: saved
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to send message: ' + err.message });
    }
});

// Process / Dequeue oldest notification for the current user in FIFO order
app.post('/api/notifications/dequeue', requireAuth, async (req, res) => {
    try {
        const allItems = notificationQueue.getElements();
        let oldestForUser = null;

        for (let i = 0; i < allItems.length; i++) {
            if (Number(allItems[i].user_id) === Number(req.user.id)) {
                oldestForUser = allItems[i];
                break;
            }
        }

        if (!oldestForUser) {
            return res.status(404).json({ error: 'Your notification queue is empty.' });
        }

        await dbRun('DELETE FROM notifications WHERE id = ?', [oldestForUser.id]);
        notificationQueue.deleteById(oldestForUser.id);

        res.json({
            message: 'Oldest notification dequeued (FIFO).',
            dequeued: oldestForUser
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to dequeue notification: ' + err.message });
    }
});

app.put('/api/notifications/:id/read', requireAuth, async (req, res) => {
    try {
        const notifId = Number(req.params.id);
        const notif = await dbGet('SELECT * FROM notifications WHERE id = ?', [notifId]);
        if (!notif || Number(notif.user_id) !== Number(req.user.id)) {
            return res.status(404).json({ error: 'Notification not found.' });
        }

        await dbRun('UPDATE notifications SET is_read = 1 WHERE id = ?', [notifId]);
        notificationQueue.markAsRead(notifId);

        res.json({ message: 'Notification marked as read.' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to update notification: ' + err.message });
    }
});

// =============================================================
// SPACES / LIVE DISCUSSION ROUTES
// =============================================================

app.get('/api/spaces', requireAuth, async (req, res) => {
    try {
        const spaces = await dbAll('SELECT * FROM spaces ORDER BY id ASC');
        const result = [];

        for (let i = 0; i < spaces.length; i++) {
            const sp = spaces[i];
            const rows = await dbAll(
                'SELECT username FROM space_participants WHERE space_id = ? ORDER BY id ASC',
                [sp.id]
            );
            const participants = rows.map((r) => r.username);
            result.push({
                id: sp.id,
                name: sp.name,
                host_name: sp.host_name,
                description: sp.description,
                created_at: sp.created_at,
                participants,
                participant_count: participants.length,
                is_participant: participants.includes(req.user.username)
            });
        }

        res.json({ spaces: result });
    } catch (err) {
        res.status(500).json({ error: 'Failed to load Spaces: ' + err.message });
    }
});

app.post('/api/spaces/:id/join', requireAuth, async (req, res) => {
    try {
        const spaceId = Number(req.params.id);
        const space = await dbGet('SELECT * FROM spaces WHERE id = ?', [spaceId]);
        if (!space) {
            return res.status(404).json({ error: 'Space not found.' });
        }

        const existing = await dbGet(
            'SELECT id FROM space_participants WHERE space_id = ? AND user_id = ?',
            [spaceId, req.user.id]
        );
        if (existing) {
            return res.status(409).json({ error: 'You are already a participant!' });
        }

        await dbRun(
            'INSERT INTO space_participants (space_id, user_id, username) VALUES (?, ?, ?)',
            [spaceId, req.user.id, req.user.username]
        );

        const rows = await dbAll(
            'SELECT username FROM space_participants WHERE space_id = ? ORDER BY id ASC',
            [spaceId]
        );
        const participants = rows.map((r) => r.username);

        res.json({
            message: `Joined "${space.name}"!`,
            participants,
            participant_count: participants.length
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to join Space: ' + err.message });
    }
});

app.post('/api/spaces/:id/leave', requireAuth, async (req, res) => {
    try {
        const spaceId = Number(req.params.id);
        await dbRun(
            'DELETE FROM space_participants WHERE space_id = ? AND user_id = ?',
            [spaceId, req.user.id]
        );

        const rows = await dbAll(
            'SELECT username FROM space_participants WHERE space_id = ? ORDER BY id ASC',
            [spaceId]
        );
        const participants = rows.map((r) => r.username);

        res.json({
            message: 'Left Space.',
            participants,
            participant_count: participants.length
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to leave Space: ' + err.message });
    }
});

// =============================================================
// ADMIN PANEL ROUTES (PROTECTED BY requireAdmin)
// =============================================================

app.get('/api/admin/stats', requireAdmin, async (req, res) => {
    try {
        const usersCount = (await dbGet('SELECT COUNT(*) AS count FROM users')).count;
        const postsCount = (await dbGet('SELECT COUNT(*) AS count FROM posts')).count;
        const communitiesCount = (await dbGet('SELECT COUNT(*) AS count FROM communities')).count;
        const commentsCount = (await dbGet('SELECT COUNT(*) AS count FROM comments')).count;
        const notificationsCount = (await dbGet('SELECT COUNT(*) AS count FROM notifications')).count;
        const spacesCount = (await dbGet('SELECT COUNT(*) AS count FROM spaces')).count;
        const participantsCount = (await dbGet('SELECT COUNT(*) AS count FROM space_participants')).count;

        const recentPosts = await dbAll(`
            SELECT p.id, p.title, u.username, c.name AS community_name, p.created_at
            FROM posts p
            JOIN users u ON p.user_id = u.id
            JOIN communities c ON p.community_id = c.id
            ORDER BY p.id DESC LIMIT 5
        `);
        const recentUsers = await dbAll(
            'SELECT id, username, email, role, is_active, created_at FROM users ORDER BY id DESC LIMIT 5'
        );

        res.json({
            stats: {
                users: usersCount,
                posts: postsCount,
                communities: communitiesCount,
                comments: commentsCount,
                notifications: notificationsCount,
                spaces: spacesCount,
                spaceParticipants: participantsCount
            },
            recentPosts,
            recentUsers
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to load admin stats: ' + err.message });
    }
});

// Admin User Management
app.get('/api/admin/users', requireAdmin, async (req, res) => {
    try {
        const search = req.query.q ? req.query.q.trim().toLowerCase() : '';
        let users = await dbAll(`
            SELECT u.id, u.username, u.email, u.role, u.is_active, u.created_at,
                   (SELECT COUNT(*) FROM posts p WHERE p.user_id = u.id) AS post_count,
                   (SELECT COUNT(*) FROM comments c WHERE c.user_id = u.id) AS comment_count
            FROM users u
            ORDER BY u.id ASC
        `);

        if (search) {
            users = users.filter((u) =>
                u.username.toLowerCase().includes(search) ||
                u.email.toLowerCase().includes(search)
            );
        }
        res.json({ users });
    } catch (err) {
        res.status(500).json({ error: 'Failed to load users: ' + err.message });
    }
});

app.put('/api/admin/users/:id/toggle-active', requireAdmin, async (req, res) => {
    try {
        const targetId = Number(req.params.id);
        if (targetId === req.user.id) {
            return res.status(400).json({ error: 'You cannot deactivate your own admin account.' });
        }

        const user = await dbGet('SELECT id, username, is_active FROM users WHERE id = ?', [targetId]);
        if (!user) {
            return res.status(404).json({ error: 'User not found.' });
        }

        const newStatus = user.is_active === 1 ? 0 : 1;
        await dbRun('UPDATE users SET is_active = ? WHERE id = ?', [newStatus, targetId]);

        res.json({
            message: `User ${user.username} is now ${newStatus === 1 ? 'Active' : 'Deactivated'}.`,
            is_active: newStatus
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to update user status: ' + err.message });
    }
});

app.delete('/api/admin/users/:id', requireAdmin, async (req, res) => {
    try {
        const targetId = Number(req.params.id);
        if (targetId === req.user.id) {
            return res.status(400).json({ error: 'You cannot delete your own admin account.' });
        }

        await dbRun('DELETE FROM users WHERE id = ?', [targetId]);
        await loadDataStructuresFromDB();

        res.json({ message: 'User deleted and Data Structures synchronized.' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to delete user: ' + err.message });
    }
});

// Admin Post Management (Max-Heap)
app.get('/api/admin/posts', requireAdmin, (req, res) => {
    const search = req.query.q ? req.query.q.trim().toLowerCase() : '';
    let posts = feedMaxHeap.getSortedPosts();

    if (search) {
        posts = posts.filter((p) =>
            p.title.toLowerCase().includes(search) ||
            p.username.toLowerCase().includes(search) ||
            p.community_name.toLowerCase().includes(search) ||
            (p.hashtags && p.hashtags.toLowerCase().includes(search))
        );
    }

    res.json({ posts });
});

app.delete('/api/admin/posts/:id', requireAdmin, async (req, res) => {
    try {
        const postId = Number(req.params.id);
        await dbRun('DELETE FROM posts WHERE id = ?', [postId]);
        feedMaxHeap.removeById(postId);

        res.json({ message: 'Post deleted from SQLite and Max-Heap.' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to delete post: ' + err.message });
    }
});

// Admin Community Management (Graph)
app.get('/api/admin/communities', requireAdmin, async (req, res) => {
    try {
        const communities = await dbAll(`
            SELECT c.*,
                   (SELECT COUNT(*) FROM posts p WHERE p.community_id = c.id) AS post_count
            FROM communities c
            ORDER BY c.id ASC
        `);

        const enriched = communities.map((c) => ({
            ...c,
            member_count: socialGraph.getDegree(c.name)
        }));
        res.json({ communities: enriched });
    } catch (err) {
        res.status(500).json({ error: 'Failed to load communities: ' + err.message });
    }
});

app.post('/api/admin/communities', requireAdmin, async (req, res) => {
    try {
        let name = req.body.name ? req.body.name.trim() : '';
        const description = req.body.description ? req.body.description.trim() : '';

        if (!name || !description) {
            return res.status(400).json({ error: 'Community name and description are required.' });
        }
        if (!name.startsWith('r/')) {
            name = 'r/' + name;
        }

        const existing = await dbGet('SELECT id FROM communities WHERE LOWER(name) = LOWER(?)', [name]);
        if (existing) {
            return res.status(409).json({ error: 'Community already exists.' });
        }

        const result = await dbRun(
            'INSERT INTO communities (name, description) VALUES (?, ?)',
            [name, description]
        );
        socialGraph.addVertex(name);

        const created = await dbGet('SELECT * FROM communities WHERE id = ?', [result.lastID]);
        res.status(201).json({ community: created });
    } catch (err) {
        res.status(500).json({ error: 'Failed to create community: ' + err.message });
    }
});

app.put('/api/admin/communities/:id', requireAdmin, async (req, res) => {
    try {
        const commId = Number(req.params.id);
        let name = req.body.name ? req.body.name.trim() : '';
        const description = req.body.description ? req.body.description.trim() : '';

        if (!name || !description) {
            return res.status(400).json({ error: 'Community name and description are required.' });
        }
        if (!name.startsWith('r/')) {
            name = 'r/' + name;
        }

        await dbRun('UPDATE communities SET name = ?, description = ? WHERE id = ?', [name, description, commId]);
        await loadDataStructuresFromDB();

        res.json({ message: 'Community updated.' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to update community: ' + err.message });
    }
});

app.delete('/api/admin/communities/:id', requireAdmin, async (req, res) => {
    try {
        const commId = Number(req.params.id);
        await dbRun('DELETE FROM communities WHERE id = ?', [commId]);
        await loadDataStructuresFromDB();
        res.json({ message: 'Community deleted and Graph/MaxHeap synchronized.' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to delete community: ' + err.message });
    }
});

// Admin Notification Management (FIFO Queue)
app.get('/api/admin/notifications', requireAdmin, async (req, res) => {
    try {
        const items = notificationQueue.getElements();
        const users = await dbAll('SELECT id, username FROM users');
        const usernameMap = {};
        for (let i = 0; i < users.length; i++) {
            usernameMap[users[i].id] = users[i].username;
        }

        const enriched = items.map((n, idx) => ({
            ...n,
            queuePosition: idx === 0 ? 'FRONT (Oldest)' : idx === items.length - 1 ? 'REAR (Newest)' : `Index ${idx}`,
            username: usernameMap[n.user_id] || 'Unknown'
        }));

        res.json({ notifications: enriched });
    } catch (err) {
        res.status(500).json({ error: 'Failed to load notifications: ' + err.message });
    }
});

app.post('/api/admin/notifications/dequeue', requireAdmin, async (req, res) => {
    try {
        if (notificationQueue.isEmpty()) {
            return res.status(404).json({ error: 'Notification queue is empty.' });
        }

        const dequeued = notificationQueue.dequeue();
        await dbRun('DELETE FROM notifications WHERE id = ?', [dequeued.id]);

        res.json({
            message: 'Dequeued oldest notification from FRONT of FIFO Queue.',
            dequeued
        });
    } catch (err) {
        res.status(500).json({ error: 'Failed to dequeue notification: ' + err.message });
    }
});

app.delete('/api/admin/notifications/:id', requireAdmin, async (req, res) => {
    try {
        const notifId = Number(req.params.id);
        await dbRun('DELETE FROM notifications WHERE id = ?', [notifId]);
        notificationQueue.deleteById(notifId);
        res.json({ message: 'Notification deleted from SQLite and Queue.' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to delete notification: ' + err.message });
    }
});

// Admin Spaces Management
app.get('/api/admin/spaces', requireAdmin, async (req, res) => {
    try {
        const spaces = await dbAll('SELECT * FROM spaces ORDER BY id ASC');
        const result = [];
        for (let i = 0; i < spaces.length; i++) {
            const sp = spaces[i];
            const rows = await dbAll(
                'SELECT username FROM space_participants WHERE space_id = ? ORDER BY id ASC',
                [sp.id]
            );
            const participants = rows.map((r) => r.username);
            result.push({
                ...sp,
                participants,
                participant_count: participants.length
            });
        }
        res.json({ spaces: result });
    } catch (err) {
        res.status(500).json({ error: 'Failed to load Spaces: ' + err.message });
    }
});

app.post('/api/admin/spaces', requireAdmin, async (req, res) => {
    try {
        const name = req.body.name ? req.body.name.trim() : '';
        const hostName = req.body.host_name ? req.body.host_name.trim() : req.user.username;
        const description = req.body.description ? req.body.description.trim() : '';

        if (!name || !description) {
            return res.status(400).json({ error: 'Space name and description are required.' });
        }

        const result = await dbRun(
            'INSERT INTO spaces (name, host_name, description) VALUES (?, ?, ?)',
            [name, hostName, description]
        );
        res.status(201).json({ message: 'Space created.', spaceId: result.lastID });
    } catch (err) {
        res.status(500).json({ error: 'Failed to create Space: ' + err.message });
    }
});

app.put('/api/admin/spaces/:id', requireAdmin, async (req, res) => {
    try {
        const spaceId = Number(req.params.id);
        const name = req.body.name ? req.body.name.trim() : '';
        const hostName = req.body.host_name ? req.body.host_name.trim() : '';
        const description = req.body.description ? req.body.description.trim() : '';

        if (!name || !hostName || !description) {
            return res.status(400).json({ error: 'Name, host name, and description are required.' });
        }

        await dbRun(
            'UPDATE spaces SET name = ?, host_name = ?, description = ? WHERE id = ?',
            [name, hostName, description, spaceId]
        );
        res.json({ message: 'Space updated.' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to update Space: ' + err.message });
    }
});

app.delete('/api/admin/spaces/:id', requireAdmin, async (req, res) => {
    try {
        const spaceId = Number(req.params.id);
        await dbRun('DELETE FROM spaces WHERE id = ?', [spaceId]);
        res.json({ message: 'Space deleted.' });
    } catch (err) {
        res.status(500).json({ error: 'Failed to delete Space: ' + err.message });
    }
});

app.delete('/api/admin/spaces/:id/participants/:username', requireAdmin, async (req, res) => {
    try {
        const spaceId = Number(req.params.id);
        const username = req.params.username;

        await dbRun(
            'DELETE FROM space_participants WHERE space_id = ? AND username = ?',
            [spaceId, username]
        );
        res.json({ message: `Removed ${username} from Space.` });
    } catch (err) {
        res.status(500).json({ error: 'Failed to remove participant: ' + err.message });
    }
});

// Admin Data Structure Live Inspector endpoint
app.get('/api/admin/ds-status', requireAdmin, (req, res) => {
    const topPost = feedMaxHeap.peek();
    const topKPosts = feedMaxHeap.extractTopK(3);
    const frontNotification = notificationQueue.peek();

    res.json({
        graphStats: socialGraph.getStats(),
        adjacencyList: socialGraph.getAdjacencyList(),
        maxHeapSize: feedMaxHeap.size(),
        maxHeapTopPost: topPost,
        maxHeapTopK: topKPosts,
        queueSize: notificationQueue.size(),
        queueFront: frontNotification
    });
});

// =============================================================
// START SERVER AFTER INITIALIZING DATABASE & DATA STRUCTURES
// =============================================================
async function startServer() {
    try {
        await initializeDatabase();
        await loadDataStructuresFromDB();

        app.listen(PORT, () => {
            console.log(`Mini-Reddit server running at http://localhost:${PORT}`);
        });
    } catch (err) {
        console.error('Error starting Mini-Reddit server:', err);
        process.exit(1);
    }
}

startServer();
