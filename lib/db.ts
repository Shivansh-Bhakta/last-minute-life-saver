import { DatabaseSync } from 'node:sqlite';
import path from 'path';

// Locate database file
const dbPath = path.resolve(process.cwd(), 'data.db');
let _db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (!_db) {
    _db = new DatabaseSync(dbPath);
    // Enforce foreign key constraints
    _db.exec('PRAGMA foreign_keys = ON;');
    initSchema(_db);
  }
  return _db;
}

function initSchema(db: DatabaseSync) {
  // Create tables
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      morning_time TEXT DEFAULT '08:00',
      evening_time TEXT DEFAULT '20:00',
      timezone TEXT DEFAULT 'UTC',
      gemini_api_key TEXT,
      google_oauth_token TEXT,
      google_oauth_refresh_token TEXT,
      snooze_count_today INTEGER DEFAULT 0,
      last_snooze_date TEXT DEFAULT '',
      time_offset_ms INTEGER DEFAULT 0
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      estimated_minutes INTEGER DEFAULT 30,
      deadline TEXT,
      status TEXT DEFAULT 'pending',
      carry_over_count INTEGER DEFAULT 0,
      scheduled_start TEXT,
      scheduled_end TEXT,
      source TEXT DEFAULT 'morning',
      priority_score REAL DEFAULT 0.0,
      created_at TEXT NOT NULL
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS subtasks (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      title TEXT NOT NULL,
      estimated_minutes INTEGER DEFAULT 15,
      status TEXT DEFAULT 'pending',
      FOREIGN KEY(task_id) REFERENCES tasks(id) ON DELETE CASCADE
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS checkins (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      raw_input TEXT NOT NULL,
      transcribed_from_voice INTEGER DEFAULT 0,
      created_at TEXT NOT NULL
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS category_scores (
      user_id TEXT NOT NULL,
      category TEXT NOT NULL,
      completion_rate REAL DEFAULT 1.0,
      total_tasks INTEGER DEFAULT 0,
      completed_tasks INTEGER DEFAULT 0,
      last_updated TEXT NOT NULL,
      PRIMARY KEY (user_id, category)
    );
  `);

  // Ensure default user exists
  const userCheck = db.prepare('SELECT count(*) as count FROM users WHERE id = ?').get('default-user') as { count: number };
  if (userCheck.count === 0) {
    db.prepare(`
      INSERT INTO users (id, name, morning_time, evening_time, timezone)
      VALUES (?, ?, ?, ?, ?)
    `).run('default-user', 'User', '08:00', '20:00', 'UTC');
  }
}

// Interface types
export interface User {
  id: string;
  name: string;
  morning_time: string;
  evening_time: string;
  timezone: string;
  gemini_api_key?: string;
  google_oauth_token?: string;
  google_oauth_refresh_token?: string;
  snooze_count_today: number;
  last_snooze_date: string;
  last_snooze_time?: string;
  time_offset_ms: number;
}

export interface Task {
  id: string;
  user_id: string;
  title: string;
  category: string;
  estimated_minutes: number;
  deadline?: string;
  status: 'pending' | 'done' | 'carried_over';
  carry_over_count: number;
  scheduled_start?: string;
  scheduled_end?: string;
  source: 'morning' | 'agent' | 'calendar';
  priority_score: number;
  created_at: string;
}

export interface Subtask {
  id: string;
  task_id: string;
  title: string;
  estimated_minutes: number;
  status: 'pending' | 'done';
}

export interface CheckIn {
  id: string;
  user_id: string;
  type: 'morning' | 'evening';
  raw_input: string;
  transcribed_from_voice: number;
  created_at: string;
}

export interface CategoryScore {
  user_id: string;
  category: string;
  completion_rate: number;
  total_tasks: number;
  completed_tasks: number;
  last_updated: string;
}

// User helper methods
export function getUser(userId: string): User {
  const db = getDb();
  const stmt = db.prepare('SELECT * FROM users WHERE id = ?');
  return stmt.get(userId) as unknown as User;
}

export function updateUser(userId: string, updates: Partial<User>) {
  const db = getDb();
  const fields = Object.keys(updates);
  if (fields.length === 0) return;

  const sets = fields.map(field => `${field} = ?`).join(', ');
  const values = fields.map(field => (updates as any)[field]);
  
  const query = `UPDATE users SET ${sets} WHERE id = ?`;
  db.prepare(query).run(...values, userId);
}

// Task helper methods
export function getTasks(userId: string): Task[] {
  const db = getDb();
  const stmt = db.prepare('SELECT * FROM tasks WHERE user_id = ? ORDER BY priority_score DESC');
  return stmt.all(userId) as unknown as Task[];
}

export function getTask(taskId: string): Task | undefined {
  const db = getDb();
  const stmt = db.prepare('SELECT * FROM tasks WHERE id = ?');
  return stmt.get(taskId) as unknown as Task | undefined;
}

export function createTask(task: Omit<Task, 'carry_over_count' | 'priority_score'> & Partial<Pick<Task, 'carry_over_count' | 'priority_score'>>) {
  const db = getDb();
  const stmt = db.prepare(`
    INSERT INTO tasks (id, user_id, title, category, estimated_minutes, deadline, status, carry_over_count, scheduled_start, scheduled_end, source, priority_score, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run(
    task.id,
    task.user_id,
    task.title,
    task.category,
    task.estimated_minutes,
    task.deadline || null,
    task.status || 'pending',
    task.carry_over_count || 0,
    task.scheduled_start || null,
    task.scheduled_end || null,
    task.source,
    task.priority_score || 0.0,
    task.created_at
  );
}

export function updateTask(taskId: string, updates: Partial<Task>) {
  const db = getDb();
  const fields = Object.keys(updates);
  if (fields.length === 0) return;

  const sets = fields.map(field => `${field} = ?`).join(', ');
  const values = fields.map(field => {
    const val = (updates as any)[field];
    return val === undefined ? null : val;
  });

  const query = `UPDATE tasks SET ${sets} WHERE id = ?`;
  db.prepare(query).run(...values, taskId);
}

export function deleteTask(taskId: string) {
  const db = getDb();
  db.prepare('DELETE FROM tasks WHERE id = ?').run(taskId);
}

// Subtask helper methods
export function getSubtasks(taskId: string): Subtask[] {
  const db = getDb();
  const stmt = db.prepare('SELECT * FROM subtasks WHERE task_id = ?');
  return stmt.all(taskId) as unknown as Subtask[];
}

export function createSubtask(subtask: Subtask) {
  const db = getDb();
  const stmt = db.prepare(`
    INSERT INTO subtasks (id, task_id, title, estimated_minutes, status)
    VALUES (?, ?, ?, ?, ?)
  `);
  stmt.run(subtask.id, subtask.task_id, subtask.title, subtask.estimated_minutes, subtask.status);
}

export function updateSubtask(subtaskId: string, updates: Partial<Subtask>) {
  const db = getDb();
  const fields = Object.keys(updates);
  if (fields.length === 0) return;

  const sets = fields.map(field => `${field} = ?`).join(', ');
  const values = fields.map(field => (updates as any)[field]);

  const query = `UPDATE subtasks SET ${sets} WHERE id = ?`;
  db.prepare(query).run(...values, subtaskId);
}

// Checkin helper methods
export function createCheckIn(checkin: CheckIn) {
  const db = getDb();
  const stmt = db.prepare(`
    INSERT INTO checkins (id, user_id, type, raw_input, transcribed_from_voice, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  stmt.run(checkin.id, checkin.user_id, checkin.type, checkin.raw_input, checkin.transcribed_from_voice, checkin.created_at);
}

export function getCheckIns(userId: string): CheckIn[] {
  const db = getDb();
  const stmt = db.prepare('SELECT * FROM checkins WHERE user_id = ? ORDER BY created_at DESC');
  return stmt.all(userId) as unknown as CheckIn[];
}

// Category score helper methods
export function getCategoryScores(userId: string): CategoryScore[] {
  const db = getDb();
  const stmt = db.prepare('SELECT * FROM category_scores WHERE user_id = ?');
  return stmt.all(userId) as unknown as CategoryScore[];
}

export function updateCategoryScore(userId: string, category: string, totalInc: number, completedInc: number, nowIso: string) {
  const db = getDb();
  // Check if exists
  const existing = db.prepare('SELECT * FROM category_scores WHERE user_id = ? AND category = ?').get(userId, category) as unknown as CategoryScore | undefined;

  if (existing) {
    const total_tasks = existing.total_tasks + totalInc;
    const completed_tasks = existing.completed_tasks + completedInc;
    const completion_rate = total_tasks > 0 ? completed_tasks / total_tasks : 1.0;

    db.prepare(`
      UPDATE category_scores
      SET total_tasks = ?, completed_tasks = ?, completion_rate = ?, last_updated = ?
      WHERE user_id = ? AND category = ?
    `).run(total_tasks, completed_tasks, completion_rate, nowIso, userId, category);
  } else {
    const total_tasks = Math.max(0, totalInc);
    const completed_tasks = Math.max(0, completedInc);
    const completion_rate = total_tasks > 0 ? completed_tasks / total_tasks : 1.0;

    db.prepare(`
      INSERT INTO category_scores (user_id, category, total_tasks, completed_tasks, completion_rate, last_updated)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(userId, category, total_tasks, completed_tasks, completion_rate, nowIso);
  }
}
