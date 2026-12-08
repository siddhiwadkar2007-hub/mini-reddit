/**
 * database.js - SQLite Database Initialization & Query Helpers
 * Automatically creates the database folder, database file, all 9 required tables,
 * and meaningful sample records if the database is empty.
 */

const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();
const { hashPassword } = require('./auth');

const DB_FOLDER = process.env.DB_DIR
    ? path.resolve(process.env.DB_DIR)
    : path.join(__dirname, '..', 'database');
const DB_PATH = path.join(DB_FOLDER, 'mini_reddit.db');

// Automatically create the database folder if it does not exist
if (!fs.existsSync(DB_FOLDER)) {
    fs.mkdirSync(DB_FOLDER, { recursive: true });
}

// Open (or automatically create) the SQLite database file
const db = new sqlite3.Database(DB_PATH, (err) => {
    if (err) {
        console.error('Failed to connect to SQLite database:', err.message);
    } else {
        console.log('Connected to SQLite database at:', DB_PATH);
    }
});

// Enable foreign key constraints in SQLite
db.run('PRAGMA foreign_keys = ON');

/**
 * Promise wrapper for db.run (INSERT, UPDATE, DELETE, CREATE)
 */
function dbRun(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, params, function (err) {
            if (err) {
                reject(err);
            } else {
                resolve({ lastID: this.lastID, changes: this.changes });
            }
        });
    });
}

/**
 * Promise wrapper for db.get (fetch single row)
 */
function dbGet(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.get(sql, params, (err, row) => {
            if (err) {
                reject(err);
            } else {
                resolve(row);
            }
        });
    });
}

/**
 * Promise wrapper for db.all (fetch multiple rows)
 */
function dbAll(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.all(sql, params, (err, rows) => {
            if (err) {
                reject(err);
            } else {
                resolve(rows);
            }
        });
    });
}

/**
 * Automatically creates all 9 required tables and inserts sample data on first run.
 */
async function initializeDatabase() {
    // 1. Users table
    await dbRun(`
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'user',
            is_active INTEGER NOT NULL DEFAULT 1,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);

    // 2. Communities table
    await dbRun(`
        CREATE TABLE IF NOT EXISTS communities (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT UNIQUE NOT NULL,
            description TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);

    // 3. Community Members table
    await dbRun(`
        CREATE TABLE IF NOT EXISTS community_members (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            community_id INTEGER NOT NULL,
            user_id INTEGER NOT NULL,
            joined_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(community_id, user_id),
            FOREIGN KEY (community_id) REFERENCES communities(id) ON DELETE CASCADE,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )
    `);

    // 4. Posts table
    await dbRun(`
        CREATE TABLE IF NOT EXISTS posts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            community_id INTEGER NOT NULL,
            title TEXT NOT NULL,
            description TEXT NOT NULL,
            hashtags TEXT DEFAULT '',
            upvotes INTEGER NOT NULL DEFAULT 0,
            downvotes INTEGER NOT NULL DEFAULT 0,
            priority_score INTEGER NOT NULL DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY (community_id) REFERENCES communities(id) ON DELETE CASCADE
        )
    `);

    // Add priority_score column if upgrading an existing database
    const postColumns = await dbAll('PRAGMA table_info(posts)');
    const hasPriorityCol = postColumns.some((col) => col.name === 'priority_score');
    if (!hasPriorityCol) {
        await dbRun('ALTER TABLE posts ADD COLUMN priority_score INTEGER NOT NULL DEFAULT 0');
    }

    // 5. Comments table
    await dbRun(`
        CREATE TABLE IF NOT EXISTS comments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            post_id INTEGER NOT NULL,
            user_id INTEGER NOT NULL,
            content TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )
    `);

    // 6. Hashtags table
    await dbRun(`
        CREATE TABLE IF NOT EXISTS hashtags (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            tag TEXT NOT NULL,
            post_id INTEGER NOT NULL,
            UNIQUE(tag, post_id),
            FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
        )
    `);

    // 7. Notifications table
    await dbRun(`
        CREATE TABLE IF NOT EXISTS notifications (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            type TEXT NOT NULL,
            message TEXT NOT NULL,
            priority INTEGER NOT NULL DEFAULT 1,
            is_read INTEGER NOT NULL DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )
    `);

    // 8. Spaces table
    await dbRun(`
        CREATE TABLE IF NOT EXISTS spaces (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            host_name TEXT NOT NULL,
            description TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `);

    // 9. Space Participants table
    await dbRun(`
        CREATE TABLE IF NOT EXISTS space_participants (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            space_id INTEGER NOT NULL,
            user_id INTEGER NOT NULL,
            username TEXT NOT NULL,
            joined_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(space_id, user_id),
            FOREIGN KEY (space_id) REFERENCES spaces(id) ON DELETE CASCADE,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )
    `);

    // Insert sample data only if no users exist yet
    const userCount = await dbGet('SELECT COUNT(*) AS count FROM users');
    if (userCount && userCount.count === 0) {
        await insertSampleData();
    }

    // Ensure all posts have an up-to-date priority_score = upvotes + comment_count
    await dbRun(`
        UPDATE posts
        SET priority_score = upvotes + (
            SELECT COUNT(*) FROM comments WHERE comments.post_id = posts.id
        )
    `);
}

/**
 * Inserts predefined admin, sample students, communities, posts, comments,
 * hashtags, notifications, and live Spaces so the platform is ready immediately.
 */
async function insertSampleData() {
    console.log('Inserting initial sample data into SQLite...');

    // Users (1 Admin + 2 Students, default password: password123)
    const adminRes = await dbRun(
        'INSERT INTO users (username, email, password_hash, role) VALUES (?, ?, ?, ?)',
        ['admin', 'admin@minireddit.edu', hashPassword('password123'), 'admin']
    );
    const siddhiRes = await dbRun(
        'INSERT INTO users (username, email, password_hash, role) VALUES (?, ?, ?, ?)',
        ['siddhi', 'siddhi@college.edu', hashPassword('password123'), 'user']
    );
    const mansiRes = await dbRun(
        'INSERT INTO users (username, email, password_hash, role) VALUES (?, ?, ?, ?)',
        ['mansi', 'mansi@college.edu', hashPassword('password123'), 'user']
    );

    const siddhiId = siddhiRes.lastID;
    const mansiId = mansiRes.lastID;

    // Communities (6 required communities)
    const communitiesData = [
        ['r/technology', 'Latest news on AI, hardware, gadgets, and emerging tech trends.'],
        ['r/programming', 'Coding tips, JavaScript, Data Structures, algorithms, and debugging help.'],
        ['r/cricket', 'Match discussions, IPL highlights, Test cricket analysis, and player stats.'],
        ['r/college', 'Campus life, exam preparation, project ideas, and engineering memes.'],
        ['r/gaming', 'PC and console gaming discussions, indie games, and esports tournaments.'],
        ['r/education', 'Study resources, lecture notes, computer science concepts, and career advice.']
    ];

    const commIds = {};
    for (let i = 0; i < communitiesData.length; i++) {
        const res = await dbRun(
            'INSERT INTO communities (name, description) VALUES (?, ?)',
            communitiesData[i]
        );
        commIds[communitiesData[i][0]] = res.lastID;
    }

    // Community Memberships
    const memberships = [
        [commIds['r/technology'], siddhiId],
        [commIds['r/programming'], siddhiId],
        [commIds['r/college'], siddhiId],
        [commIds['r/programming'], mansiId],
        [commIds['r/education'], mansiId],
        [commIds['r/cricket'], mansiId]
    ];
    for (let i = 0; i < memberships.length; i++) {
        await dbRun(
            'INSERT INTO community_members (community_id, user_id) VALUES (?, ?)',
            memberships[i]
        );
    }

    // Sample Posts
    const samplePosts = [
        {
            userId: siddhiId,
            commId: commIds['r/technology'],
            title: 'How AI Code Assistants Are Changing College Hackathons',
            description: 'Tried building a full prototype in 24 hours during our campus hackathon. Understanding core data structures still matters the most when debugging edge cases!',
            hashtags: '#AI #Technology #College',
            upvotes: 28,
            downvotes: 2
        },
        {
            userId: mansiId,
            commId: commIds['r/programming'],
            title: 'Why Hash Tables Give O(1) Average Lookup for Hashtag Search',
            description: 'Instead of scanning every post in an array, mapping #hashtags to bucket indices using separate chaining lets us find matching posts almost instantly.',
            hashtags: '#Programming #Education #Technology',
            upvotes: 42,
            downvotes: 1
        },
        {
            userId: siddhiId,
            commId: commIds['r/cricket'],
            title: 'What a Last-Over Thriller in Yesterday Night Cricket Match!',
            description: 'Defending 12 runs in the final over with two pinpoint yorkers was unreal. Who was your Player of the Match?',
            hashtags: '#Cricket',
            upvotes: 35,
            downvotes: 3
        },
        {
            userId: mansiId,
            commId: commIds['r/college'],
            title: 'Data Structures Practical Exam Prep: Linked Lists & Heaps Cheat Sheet',
            description: 'Sharing quick notes on Singly Linked List pointer updates and Max-Heap heapifyUp/heapifyDown formulas before Friday viva!',
            hashtags: '#Education #Programming #AI',
            upvotes: 51,
            downvotes: 0
        },
        {
            userId: siddhiId,
            commId: commIds['r/gaming'],
            title: 'Best Co-op Games to Play With Hostel Friends After Exams?',
            description: 'Looking for lightweight multiplayer games that run smoothly on regular student laptops.',
            hashtags: '#Gaming #College',
            upvotes: 19,
            downvotes: 1
        }
    ];

    const createdPostIds = [];
    for (let i = 0; i < samplePosts.length; i++) {
        const p = samplePosts[i];
        const postRes = await dbRun(
            'INSERT INTO posts (user_id, community_id, title, description, hashtags, upvotes, downvotes) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [p.userId, p.commId, p.title, p.description, p.hashtags, p.upvotes, p.downvotes]
        );
        const postId = postRes.lastID;
        createdPostIds.push(postId);

        // Store normalized hashtags in hashtags table
        const tagMatches = p.hashtags.match(/#[a-zA-Z0-9_]+/g) || [];
        for (let t = 0; t < tagMatches.length; t++) {
            const cleanTag = tagMatches[t].toLowerCase();
            await dbRun(
                'INSERT OR IGNORE INTO hashtags (tag, post_id) VALUES (?, ?)',
                [cleanTag, postId]
            );
        }
    }

    // Sample Comments
    await dbRun(
        'INSERT INTO comments (post_id, user_id, content) VALUES (?, ?, ?)',
        [createdPostIds[0], mansiId, 'Totally agree! Knowing Linked Lists and Hash Tables made our backend much cleaner.']
    );
    await dbRun(
        'INSERT INTO comments (post_id, user_id, content) VALUES (?, ?, ?)',
        [createdPostIds[1], siddhiId, 'Separate chaining is super easy to explain in viva too.']
    );
    await dbRun(
        'INSERT INTO comments (post_id, user_id, content) VALUES (?, ?, ?)',
        [createdPostIds[2], mansiId, 'That slower ball on the fifth delivery changed the entire game!']
    );

    // Sample Notifications (Mention=3, Reply=2, Like=1)
    const sampleNotifs = [
        [siddhiId, 'like', 'u/mansi liked your post in r/technology.', 1],
        [siddhiId, 'reply', 'u/mansi replied to your post: "Totally agree! Knowing Linked Lists and Hash Tables..."', 2],
        [siddhiId, 'mention', 'u/mansi mentioned you in r/college: "@siddhi check this viva sheet!"', 3],
        [siddhiId, 'community', 'Community update: New exam prep thread pinned in r/college.', 1],
        [mansiId, 'mention', 'u/siddhi mentioned you in r/programming.', 3],
        [mansiId, 'like', 'u/siddhi upvoted your post in r/programming.', 1]
    ];
    for (let i = 0; i < sampleNotifs.length; i++) {
        await dbRun(
            'INSERT INTO notifications (user_id, type, message, priority) VALUES (?, ?, ?, ?)',
            sampleNotifs[i]
        );
    }

    // Sample Spaces (Live Discussion Rooms)
    const space1 = await dbRun(
        'INSERT INTO spaces (name, host_name, description) VALUES (?, ?, ?)',
        ['DSA Viva & Project Q&A', 'siddhi', 'Live study room for practicing Linked Lists, Hash Tables, Heaps, and Sets.']
    );
    const space2 = await dbRun(
        'INSERT INTO spaces (name, host_name, description) VALUES (?, ?, ?)',
        ['AI & Tech News Lounge', 'mansi', 'Discussing open-source AI tools, internships, and hackathon ideas.']
    );
    const space3 = await dbRun(
        'INSERT INTO spaces (name, host_name, description) VALUES (?, ?, ?)',
        ['Cricket Match Watch Party', 'siddhi', 'Live commentary and post-match stats discussion room.']
    );

    // Sample Space Participants
    await dbRun(
        'INSERT INTO space_participants (space_id, user_id, username) VALUES (?, ?, ?)',
        [space1.lastID, siddhiId, 'siddhi']
    );
    await dbRun(
        'INSERT INTO space_participants (space_id, user_id, username) VALUES (?, ?, ?)',
        [space1.lastID, mansiId, 'mansi']
    );
    await dbRun(
        'INSERT INTO space_participants (space_id, user_id, username) VALUES (?, ?, ?)',
        [space2.lastID, mansiId, 'mansi']
    );
    await dbRun(
        'INSERT INTO space_participants (space_id, user_id, username) VALUES (?, ?, ?)',
        [space3.lastID, siddhiId, 'siddhi']
    );

    console.log('Sample data inserted successfully.');
}

module.exports = {
    db,
    dbRun,
    dbGet,
    dbAll,
    initializeDatabase
};
