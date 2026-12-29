// One interface per database table. System columns are optional because a record
// created offline does not have them until the cloud has accepted it.
export interface Base {
  id: string
  created_at?: string
  updated_at?: string
  deleted_at?: string | null
  version?: number
  seq?: number
}
export type Priority = 'low' | 'medium' | 'high'
export type TaskType = 'recurring' | 'one_time' | 'backlog'

export interface Profile extends Base { display_name: string; currency: string }
export interface Week extends Base { week_start: string; focus: string }
export interface Goal extends Base { title: string; area: string; description: string; target_date: string | null; status: string }
export interface Milestone extends Base { goal_id: string; title: string; due_date: string | null; completed_at: string | null }
export interface Project extends Base { name: string; goal_id: string | null; description: string; status: string; progress: number; due_date: string | null }
export interface Task extends Base {
  name: string; category: string; duration_minutes: number; description: string
  priority: Priority; deadline: string | null; task_type: TaskType; week_start: string | null; project_id: string | null
}
export interface Scheduled extends Base {
  task_id: string | null; title: string; category: string; priority: Priority
  start_date: string; start_minute: number; duration_minutes: number; notes: string; completed_at: string | null
}
export interface Habit extends Base { name: string; target_per_week: number; archived: boolean }
export interface HabitLog extends Base { habit_id: string; log_date: string; done: boolean }
export interface MoodLog extends Base { log_date: string; mood: number | null; energy: number | null; note: string }
export interface TimeEntry extends Base { entry_date: string; title: string; category: string; minutes: number; project_id: string | null; note: string }
export interface Book extends Base {
  title: string; author: string; status: string; total_pages: number | null; current_page: number
  started_on: string | null; finished_on: string | null; rating: number | null; notes: string
}
export interface FitnessLog extends Base { log_date: string; title: string; minutes: number | null; distance_km: number | null; weight_kg: number | null; notes: string }
export interface Expense extends Base { spent_on: string; amount: number; category: string; note: string }
export interface SavingsGoal extends Base { name: string; target_amount: number; target_date: string | null }
export interface SavingsEntry extends Base { savings_goal_id: string; entry_date: string; amount: number }
export interface LearningItem extends Base { title: string; area: string; provider: string; status: string; progress: number; target_date: string | null; notes: string }
export interface TravelItem extends Base {
  place: string; country: string; status: string; start_date: string | null; end_date: string | null
  budget: number | null; rating: number | null; notes: string
}
export interface JournalEntry extends Base { entry_date: string; kind: 'daily' | 'weekly'; title: string; body: string }

export interface Tables {
  profiles: Profile; weeks: Week; goals: Goal; milestones: Milestone; projects: Project
  tasks: Task; scheduled_tasks: Scheduled; habits: Habit; habit_logs: HabitLog; mood_logs: MoodLog
  time_entries: TimeEntry; books: Book; fitness_logs: FitnessLog; expenses: Expense
  savings_goals: SavingsGoal; savings_entries: SavingsEntry; learning_items: LearningItem
  travel_items: TravelItem; journal_entries: JournalEntry
}
export type TableName = keyof Tables

// Parents come before children: queued edits are uploaded in this order.
export const TABLES: TableName[] = [
  'profiles', 'weeks', 'goals', 'milestones', 'projects', 'tasks', 'scheduled_tasks', 'habits', 'habit_logs',
  'mood_logs', 'time_entries', 'books', 'fitness_logs', 'expenses', 'savings_goals', 'savings_entries',
  'learning_items', 'travel_items', 'journal_entries',
]
export const TABLE_LABELS: Record<TableName, string> = {
  profiles: 'Profile', weeks: 'Week', goals: 'Goal', milestones: 'Milestone', projects: 'Project', tasks: 'Library task',
  scheduled_tasks: 'Scheduled task', habits: 'Habit', habit_logs: 'Habit tick', mood_logs: 'Mood', time_entries: 'Time entry',
  books: 'Book', fitness_logs: 'Fitness record', expenses: 'Expense', savings_goals: 'Savings goal',
  savings_entries: 'Savings deposit', learning_items: 'Learning item', travel_items: 'Travel item', journal_entries: 'Journal entry',
}
export function rowTitle(row: Record<string, any>): string {
  return row.title || row.name || row.place || row.display_name || row.note ||
    row.entry_date || row.log_date || row.spent_on || row.week_start || 'Untitled'
}
