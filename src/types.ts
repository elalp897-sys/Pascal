export type Page = 'dashboard' | 'learn' | 'practice' | 'editor' | 'achievements' | 'polytech' | 'profile' | 'settings';

export interface UserProfile {
  name: string;
  avatar: string;
  createdAt: string;
}

export interface TestResult {
  id: string;
  score: number;
  total: number;
  completedAt: string;
}

export interface SavedProgram {
  id: string;
  name: string;
  code: string;
  updatedAt: string;
}

export interface ProgressData {
  completedLessons: string[];
  solvedTasks: string[];
  testResults: TestResult[];
  savedPrograms: SavedProgram[];
  draftProgram: SavedProgram | null;
  achievements: string[];
  streak: number;
  lastActiveDate: string;
}

export interface AppState {
  schemaVersion: number;
  profile: UserProfile;
  progress: ProgressData;
}

export interface UiSettings {
  theme: 'dark' | 'light';
  compactMode: boolean;
  lastPage: Page;
}

export interface LessonSection {
  title: string;
  paragraphs: string[];
}

export interface LessonStep {
  title: string;
  detail: string;
}

export interface LessonCodeNote {
  code: string;
  meaning: string;
}

export interface LessonMistake {
  wrong: string;
  correct: string;
  reason: string;
}

export interface LessonCheckpoint {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface Lesson {
  id: string;
  title: string;
  duration: string;
  description: string;
  body: string[];
  code: string;
  task: string;
  moduleId: string;
  objectives: string[];
  sections: LessonSection[];
  walkthrough: LessonStep[];
  codeNotes: LessonCodeNote[];
  mistakes: LessonMistake[];
  recap: string[];
  checkpoint: LessonCheckpoint;
}

export interface CourseModule {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  accent: string;
  lessons: Lesson[];
}
