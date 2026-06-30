const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');

async function testRawDb() {
  console.log('--- STARTING RAW SQLITE DATABASE TEST ---');
  
  const testDbPath = path.resolve(__dirname, 'test-data.db');
  // Clean up previous test run if exists
  if (fs.existsSync(testDbPath)) {
    fs.unlinkSync(testDbPath);
  }

  const db = new DatabaseSync(testDbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  console.log('✓ DatabaseSync initialized with foreign_keys enabled.');

  // Create tables
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      morning_time TEXT DEFAULT '08:00',
      evening_time TEXT DEFAULT '20:00',
      timezone TEXT DEFAULT 'UTC',
      snooze_count_today INTEGER DEFAULT 0,
      last_snooze_date TEXT DEFAULT ''
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      estimated_minutes INTEGER DEFAULT 30,
      status TEXT DEFAULT 'pending',
      carry_over_count INTEGER DEFAULT 0,
      scheduled_start TEXT,
      scheduled_end TEXT
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS subtasks (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      title TEXT NOT NULL,
      status TEXT DEFAULT 'pending',
      FOREIGN KEY(task_id) REFERENCES tasks(id) ON DELETE CASCADE
    );
  `);

  console.log('✓ Schemas created successfully.');

  // Insert mock user
  db.prepare(`
    INSERT INTO users (id, name, morning_time, evening_time)
    VALUES (?, ?, ?, ?)
  `).run('default-user', 'Test Master', '08:00', '20:00');
  
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get('default-user');
  console.log('User loaded:', user);
  if (user && user.name === 'Test Master') {
    console.log('✓ User retrieval passed.');
  } else {
    throw new Error('User check failed');
  }

  // Insert mock task
  const taskId = 'task-uuid-123';
  db.prepare(`
    INSERT INTO tasks (id, user_id, title, category, estimated_minutes)
    VALUES (?, ?, ?, ?, ?)
  `).run(taskId, 'default-user', 'Code Login System', 'work', 90);

  // Insert subtasks
  db.prepare(`
    INSERT INTO subtasks (id, task_id, title)
    VALUES (?, ?, ?)
  `).run('subtask-1', taskId, 'Design database schema');

  db.prepare(`
    INSERT INTO subtasks (id, task_id, title)
    VALUES (?, ?, ?)
  `).run('subtask-2', taskId, 'Implement API routes');

  const subtasks = db.prepare('SELECT * FROM subtasks WHERE task_id = ?').all(taskId);
  console.log('Subtasks loaded:', subtasks);
  if (subtasks.length === 2) {
    console.log('✓ Subtask retrieval passed.');
  } else {
    throw new Error('Subtask count mismatch');
  }

  // Check delete cascade
  db.prepare('DELETE FROM tasks WHERE id = ?').run(taskId);
  const remainingSubtasks = db.prepare('SELECT * FROM subtasks WHERE task_id = ?').all(taskId);
  console.log('Subtasks remaining after task deletion:', remainingSubtasks);
  if (remainingSubtasks.length === 0) {
    console.log('✓ Foreign keys cascade delete verified successfully!');
  } else {
    throw new Error('Cascade delete failed: subtasks were not cleaned up');
  }

  // Clean up
  db.close();
  if (fs.existsSync(testDbPath)) {
    fs.unlinkSync(testDbPath);
  }
  console.log('\n--- ALL RAW SQLITE TESTS PASSED ---');
}

testRawDb().catch(err => {
  console.error('❌ RAW SQLITE TEST FAILED:', err);
  process.exit(1);
});
