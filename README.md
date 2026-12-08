# Mini-Reddit: A Social Media Platform Aligned with Four Data Structures

## 1. Project Introduction
**Mini-Reddit** is a complete Reddit-inspired social media platform with a **User Panel** and a protected **Admin Panel**. It is aligned strictly with the technical paper:

> *"Data Structure Analysis of Reddit: Mapping Social Media Features to Efficient Data Structures"*

Four core Data Structures power the actual features of the platform alongside an SQLite database:

1. **Graph (Adjacency List)** (`js/graph.js`) — **User and Community Relationships**
2. **Max-Heap / Priority Queue** (`js/maxHeap.js`) — **Home Feed and Post Recommendations**
3. **Queue (FIFO)** (`js/queue.js`) — **Messages and Notifications**
4. **Stack (LIFO)** (`js/stack.js`) — **Navigation and Action History**

---

## 2. Technologies Used
- **Frontend:** HTML, CSS, Vanilla JavaScript
- **Backend:** Node.js, Express.js
- **Database:** SQLite (`sqlite3`, auto-created at `database/mini_reddit.db`)

---

## 3. Folder Structure

```text
Mini-Reddit/
├── index.html          # User Panel (Home Feed, Communities, Messages/Inbox, Spaces, History)
├── login.html          # User Login Page
├── register.html       # User Registration Page
├── admin.html          # Protected Admin Panel
├── css/
│   └── style.css       # Light Reddit-inspired stylesheet
├── js/
│   ├── graph.js        # Graph (Adjacency List) for User & Community Relationships
│   ├── maxHeap.js      # Max-Heap / Priority Queue for Home Feed & Recommendations
│   ├── queue.js        # FIFO Queue (frontIndex pointer, O(1) dequeue) for Messages & Notifications
│   ├── stack.js        # LIFO Stack for Navigation & Action History (Back/Undo)
│   └── main.js         # User Panel JavaScript controller
├── admin/
│   └── admin.js        # Admin Panel JavaScript controller
├── server/
│   ├── server.js       # Express API & Data Structure integration
│   ├── database.js     # Automatic SQLite setup, 9 tables & initial accounts/data
│   └── auth.js         # Password hashing & role-based authentication
├── assets/             # Static assets folder
├── database/           # Auto-created SQLite database directory
├── package.json
└── README.md
```

---

## 4. Installation & How to Run

1. Open the `Mini-Reddit` folder in **VS Code**:
   ```powershell
   cd D:\xampp\htdocs\Reddit\Mini-Reddit
   ```
2. Install dependencies (if not already installed):
   ```powershell
   npm.cmd install
   ```
3. Start the server:
   ```powershell
   node server/server.js
   ```
4. Open in your browser:
   - **User Platform:** `http://localhost:3000/login.html`
   - **Admin Panel:** `http://localhost:3000/admin.html`

---

## 5. Login Credentials

### Admin Account (`admin.html`)
- **Username:** `admin`
- **Password:** `password123`

### User Accounts (`login.html`)
- **Username:** `siddhi` | **Password:** `password123`
- **Username:** `mansi` | **Password:** `password123`
*(You can also register new accounts on `register.html`.)*

---

## 6. How Each Data Structure Is Used & Complexity Table

| Feature | Data Structure | File | Key Operations & Time Complexity | Space Complexity |
| :--- | :--- | :--- | :--- | :--- |
| **User & Community Relationships** | Graph (Adjacency List) | `js/graph.js` | Search / connection check: `O(V + E)` worst case | `O(V + E)` |
| **Home Feed & Post Recommendations** | Max-Heap / Priority Queue | `js/maxHeap.js` | Extract Top-K posts: `O(K log n)` • Insert / Extract Max: `O(log n)` • Peek: `O(1)` | `O(n)` |
| **Messages & Notifications** | Queue (FIFO) | `js/queue.js` | Enqueue / Dequeue: `O(1)` amortized • Peek: `O(1)` | `O(m)` |
| **Navigation & Action History** | Stack (LIFO) | `js/stack.js` | Push / Pop / Peek: `O(1)` | `O(s)` |

### 1. Graph (Adjacency List) — `js/graph.js`
- Users and communities are vertices (`addVertex()`). Joining a community creates an undirected edge (`addEdge()`) and leaving removes it (`removeEdge()`).
- Duplicate edges are prevented using `hasEdge()`, and `"My Communities Feed"` retrieves connected communities via `getNeighbors(username)`.

### 2. Max-Heap / Priority Queue — `js/maxHeap.js`
- Every post's priority is computed automatically as **`Post Priority = Total Likes + Total Comments`**.
- `insert()` adds a post and restores order with `heapifyUp()`. When likes or comments change, `updatePost()` recalculates priority and re-heapifies.
- **Popular** feed and **Top-3 Recommended Posts** use `getSortedPosts()` and `extractTopK(3)`. Equal-priority ties show the newer post first.

### 3. Queue (FIFO) — `js/queue.js`
- Incoming direct messages, mentions, replies, likes, and community updates are added to the rear using `enqueue()`.
- Uses a `frontIndex` pointer instead of `Array.shift()` so `dequeue()` processes the oldest item from the front in `O(1)` amortized time.

### 4. Stack (LIFO) — `js/stack.js`
- Navigation transitions and user actions (liking, commenting, joining/leaving communities, sending messages) are pushed onto the stack via `push()`.
- Clicking the **Back** button pops the current state (`pop()`) and restores the previous screen (`peek()`).
