-- Smart Habit Tracker with Progress Analytics
-- MySQL / MariaDB Database Schema

CREATE DATABASE IF NOT EXISTS smart_habit_tracker
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE smart_habit_tracker;

-- 1. Users Table
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  timezone VARCHAR(64) NOT NULL DEFAULT 'UTC',
  daily_goal_percent TINYINT UNSIGNED NOT NULL DEFAULT 80,
  theme VARCHAR(16) NOT NULL DEFAULT 'light',
  notifications_enabled TINYINT(1) NOT NULL DEFAULT 1,
  sound_enabled TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. Persistent Sessions Table
CREATE TABLE IF NOT EXISTS sessions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_sessions_user (user_id),
  INDEX idx_sessions_expires (expires_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id)
    REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 3. Habits Table
CREATE TABLE IF NOT EXISTS habits (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  name VARCHAR(140) NOT NULL,
  description TEXT,
  category VARCHAR(48) NOT NULL DEFAULT 'Productivity',
  frequency ENUM('daily', 'weekly', 'monthly') NOT NULL DEFAULT 'daily',
  color VARCHAR(16) NOT NULL DEFAULT '#0F766E',
  icon VARCHAR(32) NOT NULL DEFAULT 'check-circle',
  start_date DATE NOT NULL,
  target_date DATE NULL,
  reminder_enabled TINYINT(1) NOT NULL DEFAULT 0,
  reminder_time TIME NULL,
  is_archived TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_habits_user (user_id),
  INDEX idx_habits_user_freq (user_id, frequency),
  CONSTRAINT fk_habits_user FOREIGN KEY (user_id)
    REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 4. Habit Completion Logs Table
CREATE TABLE IF NOT EXISTS habit_logs (
  id INT AUTO_INCREMENT PRIMARY KEY,
  habit_id INT NOT NULL,
  user_id INT NOT NULL,
  log_date DATE NOT NULL,
  status ENUM('completed', 'pending', 'skipped') NOT NULL DEFAULT 'completed',
  note VARCHAR(255) NULL,
  completed_at DATETIME NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_habit_date (habit_id, log_date),
  INDEX idx_logs_user_date (user_id, log_date),
  INDEX idx_logs_habit_date (habit_id, log_date),
  CONSTRAINT fk_logs_habit FOREIGN KEY (habit_id)
    REFERENCES habits(id) ON DELETE CASCADE,
  CONSTRAINT fk_logs_user FOREIGN KEY (user_id)
    REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 5. Reminder Notification Log / Snooze State
CREATE TABLE IF NOT EXISTS reminder_events (
  id INT AUTO_INCREMENT PRIMARY KEY,
  habit_id INT NOT NULL,
  user_id INT NOT NULL,
  event_date DATE NOT NULL,
  state ENUM('pending', 'notified', 'snoozed', 'dismissed') NOT NULL DEFAULT 'pending',
  snooze_until DATETIME NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_reminder_habit_date (habit_id, event_date),
  CONSTRAINT fk_reminder_habit FOREIGN KEY (habit_id)
    REFERENCES habits(id) ON DELETE CASCADE,
  CONSTRAINT fk_reminder_user FOREIGN KEY (user_id)
    REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
