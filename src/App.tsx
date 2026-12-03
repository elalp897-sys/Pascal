import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity, ArrowLeft, ArrowRight, Award, BookMarked, BookOpen, Braces, Calculator, Check, CheckCircle2,
  ChevronDown, ChevronRight, CircleHelp, ClipboardCheck, Code2, Download, FileCode2, Flame,
  GraduationCap, Grid3X3, Home, Lightbulb, Menu, MessageSquare, Moon, Play, Plus, Rocket, RotateCcw, Save,
  Search, Settings, ShieldCheck, Sparkles, Sun, Terminal, Trophy, Upload, UserRound, Workflow,
  X, Zap, Repeat, GitBranch, LockKeyhole, Trash2, ExternalLink, Users, GitCompareArrows, Gamepad2,
} from 'lucide-react';
import type { AppState, Page, SavedProgram, UiSettings } from './types';
import { allLessons, modules, pascalGlossary, practiceTasks, quizQuestions } from './data/courses';
import { buildBackup, clearAppData, createDefaultState, loadAppState, loadUiSettings, makeProgram, parseBackup, saveAppState, saveUiSettings, unlockedAchievementIds } from './lib/state';
import { executeCompiledProgram, Pas2JsWasmProvider, type RunOutput } from './lib/compiler';
import { adaptConsoleInput, hasConsoleInput } from './lib/input-adapter';

const pageLabels: Record<Page, string> = {
  dashboard: 'Главная', learn: 'Обучение', practice: 'Практика', editor: 'Редактор кода',
  achievements: 'Достижения', polytech: 'Политех', profile: 'Профиль', settings: 'Настройки',
};

const navItems: Array<{ id: Page; label: string; icon: typeof Home; group: string }> = [
  { id: 'dashboard', label: 'Главная', icon: Home, group: 'ПРОСТРАНСТВО' },
  { id: 'learn', label: 'Обучение', icon: BookOpen, group: 'ПРОСТРАНСТВО' },
  { id: 'practice', label: 'Практика', icon: ClipboardCheck, group: 'ПРОСТРАНСТВО' },
  { id: 'editor', label: 'Редактор кода', icon: Code2, group: 'ИНСТРУМЕНТЫ' },
  { id: 'achievements', label: 'Достижения', icon: Trophy, group: 'ИНСТРУМЕНТЫ' },
  { id: 'polytech', label: 'Политех', icon: Users, group: 'СООБЩЕСТВО' },
];

const avatarOptions = ['🧑‍💻', '👩‍💻', '🦊', '🐼', '🦉', '🐸', '🚀', '🤖'];
const starterCode = "program Hello;\nbegin\n  Writeln('Привет, Pascal Academy!');\nend.";

type EditorTaskContext = { id: string; expected: string; title?: string; prompt?: string; hint?: string; input?: string };
const pascalCompletions = ['program', 'var', 'const', 'type', 'begin', 'end', 'if', 'then', 'else', 'case', 'of', 'for', 'to', 'downto', 'do', 'while', 'repeat', 'until', 'procedure', 'function', 'integer', 'real', 'boolean', 'string', 'char', 'array', 'Write', 'Writeln', 'Read', 'ReadLn', 'mod', 'div', 'and', 'or', 'not', 'true', 'false'];
const pascalKeywordSet = new Set(['program', 'var', 'const', 'type', 'begin', 'end', 'if', 'then', 'else', 'case', 'of', 'for', 'to', 'downto', 'do', 'while', 'repeat', 'until', 'procedure', 'function', 'array', 'record', 'set', 'with', 'uses', 'unit', 'interface', 'implementation']);
const pascalBuiltinSet = new Set(['write', 'writeln', 'read', 'readln', 'integer', 'longint', 'smallint', 'byte', 'word', 'real', 'double', 'boolean', 'string', 'char', 'abs', 'sqr', 'sqrt', 'round', 'trunc', 'ord', 'chr', 'length', 'copy', 'pos', 'inc', 'dec']);
function renderPascalLine(line: string): ReactNode {
  const pattern = /(\/\/.*|\{[^}]*\}|\(\*.*?\*\)|'(?:''|[^'])*'|\b[A-Za-z_][A-Za-z0-9_]*\b|\b\d+(?:\.\d+)?\b|:=|<=|>=|<>)/g;
  return line.split(pattern).map((part, index) => {
    if (!part) return null;
    const lower = part.toLowerCase();
    const className = part.startsWith('//') || part.startsWith('{') || part.startsWith('(*') ? 'syntax-comment'
      : part.startsWith("'") ? 'syntax-string'
      : /^\d/.test(part) ? 'syntax-number'
      : pascalKeywordSet.has(lower) ? 'syntax-keyword'
      : pascalBuiltinSet.has(lower) ? 'syntax-builtin' : '';
    return className ? <span className={className} key={index}>{part}</span> : part;
  });
}
function extractDiagnosticLine(message: string): number | null {
  const match = /\((\d+),\s*\d+\)/.exec(message) ?? /(?:line|строк[еаи])\s*(\d+)/i.exec(message) ?? /:(\d+):\d+/.exec(message);
  return match ? Number(match[1]) : null;
}


function readPageFromLocation(): Page | null {
  const allowed: Page[] = ['dashboard', 'learn', 'practice', 'editor', 'achievements', 'polytech', 'profile', 'settings'];
  const hashKey = window.location.hash.replace(/^#\/?/, '').split('/')[0] as Page;
  if (allowed.includes(hashKey)) return hashKey;

  // GitHub Pages serves the app shell through 404.html for direct nested paths.
  const base = import.meta.env.BASE_URL || '/';
  const path = window.location.pathname.startsWith(base)
    ? window.location.pathname.slice(base.length)
    : window.location.pathname.replace(/^\/+/, '');
  const pathKey = path.split('/')[0] as Page;
  return allowed.includes(pathKey) ? pathKey : null;
}

function formatDate(value: string) {
  try { return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' }).format(new Date(value)); }
  catch { return value; }
}

function progressPercent(state: AppState) {
  return Math.round((state.progress.completedLessons.length / allLessons.length) * 100);
}

function calculateCodeits(state: AppState) {
  const quizPoints = state.progress.testResults.reduce((total, result) => total + Math.round(30 * result.score / Math.max(1, result.total)), 0);
  return state.progress.completedLessons.length * 40
    + state.progress.solvedTasks.length * 25
    + state.progress.savedPrograms.length * 10
    + state.progress.streak * 10
    + quizPoints;
}

function updateStreak(state: AppState): AppState {
  const today = new Date().toISOString().slice(0, 10);
  const last = state.progress.lastActiveDate;
  if (last === today) return state;
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const streak = last === yesterday ? state.progress.streak + 1 : 1;
  return { ...state, progress: { ...state.progress, streak, lastActiveDate: today } };
}

function Toast({ message, type, onClose }: { message: string; type: 'success' | 'error' | 'info'; onClose: () => void }) {
  useEffect(() => { const timer = window.setTimeout(onClose, 3600); return () => window.clearTimeout(timer); }, [onClose]);
  return (
    <motion.div initial={{ opacity: 0, y: 18, scale: .96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12 }} className={`toast toast-${type}`} role="status">
      {type === 'success' ? <CheckCircle2 size={18} /> : type === 'error' ? <CircleHelp size={18} /> : <Lightbulb size={18} />}
      <span>{message}</span><button aria-label="Закрыть уведомление" onClick={onClose}><X size={15} /></button>
    </motion.div>
  );
}

function Sidebar({ page, navigate, profile, progress, open, onClose }: {
  page: Page; navigate: (page: Page) => void; profile: AppState['profile']; progress: number; open: boolean; onClose: () => void;
}) {
  return (
    <>
      {open && <button className="sidebar-backdrop" aria-label="Закрыть меню" onClick={onClose} />}
      <aside className={`sidebar ${open ? 'sidebar-open' : ''}`}>
        <div className="brand-lockup">
          <div className="brand-mark"><span>P</span><i /></div>
          <div><div className="brand-name">pascal<span>academy</span></div><div className="brand-caption">LEARN · BUILD · REPEAT</div></div>
          <button className="icon-btn sidebar-close" onClick={onClose} aria-label="Закрыть меню"><X size={18} /></button>
        </div>
        <div className="sidebar-profile">
          <div className="profile-avatar small-avatar">{profile.avatar}</div>
          <div className="sidebar-profile-copy"><strong>{profile.name || 'Студент'}</strong><span>Твой учебный профиль</span></div>
          <span className="online-dot" />
        </div>
        <nav className="sidebar-nav" aria-label="Основная навигация">
          {['ПРОСТРАНСТВО', 'ИНСТРУМЕНТЫ', 'СООБЩЕСТВО'].map((group) => (
            <div className="nav-group" key={group}>
              <div className="nav-group-label">{group}</div>
              {navItems.filter((item) => item.group === group).map((item) => {
                const Icon = item.icon;
                return <button key={item.id} className={`nav-item ${page === item.id ? 'active' : ''}`} onClick={() => { navigate(item.id); onClose(); }}>
                  <Icon size={18} strokeWidth={1.8} /><span>{item.label}</span>{page === item.id && <i className="nav-active-indicator" />}
                  {item.id === 'learn' && progress > 0 && <span className="nav-mini-count">{progress}%</span>}
                </button>;
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-help-card">
            <div className="help-orbit"><Lightbulb size={18} /></div>
            <strong>Нужна подсказка?</strong>
            <p>Разбирай тему по шагам и пробуй примеры в редакторе.</p>
            <button onClick={() => { navigate('learn'); onClose(); }}>К урокам <ArrowRight size={14} /></button>
          </div>
          <button className={`nav-item ${page === 'settings' ? 'active' : ''}`} onClick={() => { navigate('settings'); onClose(); }}><Settings size={18} /><span>Настройки</span></button>
          <div className="sidebar-version"><span className="version-dot" /> Локальная версия <span>v2.0</span></div>
        </div>
      </aside>
    </>
  );
}

function Topbar({ page, onMenu, onTheme, theme, profile, onProfile }: {
  page: Page; onMenu: () => void; onTheme: () => void; theme: 'dark' | 'light'; profile: AppState['profile']; onProfile: () => void;
}) {
  return (
    <header className="topbar">
      <div className="topbar-leading"><button className="icon-btn mobile-menu" onClick={onMenu} aria-label="Открыть меню"><Menu size={20} /></button><div className="breadcrumbs"><span>Pascal Academy</span><ChevronRight size={14} /><strong>{pageLabels[page]}</strong></div></div>
      <div className="topbar-actions">
        <div className="offline-indicator"><span /> Локальный режим</div>
        <button className="icon-btn theme-toggle" onClick={onTheme} aria-label={theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'}>{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
        <button className="topbar-user" onClick={onProfile}><span className="profile-avatar top-avatar">{profile.avatar}</span><span className="topbar-user-name">{profile.name || 'Студент'}</span><ChevronDown size={14} /></button>
      </div>
    </header>
  );
}

function SectionHeading({ eyebrow, title, description, right }: { eyebrow?: string; title: string; description?: string; right?: ReactNode }) {
  return <div className="section-heading"><div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1>{description && <p>{description}</p>}</div>{right}</div>;
}

function ProgressRing({ value }: { value: number }) {
  const radius = 37;
  const circumference = 2 * Math.PI * radius;
  return <div className="progress-ring-wrap"><svg viewBox="0 0 100 100" className="progress-ring"><circle cx="50" cy="50" r={radius} className="ring-track" /><circle cx="50" cy="50" r={radius} className="ring-value" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - value / 100)} transform="rotate(-90 50 50)" /></svg><div className="ring-label"><strong>{value}%</strong><span>пройдено</span></div></div>;
}

function Dashboard({ state, navigate, onSelectLesson, onOpenTask }: {
  state: AppState; navigate: (page: Page) => void; onSelectLesson: (lessonId: string) => void; onOpenTask: (code: string, task?: EditorTaskContext) => void;
}) {
  const completed = state.progress.completedLessons.length;
  const solved = state.progress.solvedTasks.length;
  const percent = progressPercent(state);
  const nextLesson = allLessons.find((lesson) => !state.progress.completedLessons.includes(lesson.id)) ?? allLessons[0];
  const continueModule = modules.find((item) => item.id === nextLesson.moduleId) ?? modules[0];
  const today = new Date();
  const daySeed = today.getFullYear() * 372 + today.getMonth() * 31 + today.getDate();
  const dailyTask = practiceTasks[daySeed % practiceTasks.length];
  const xp = calculateCodeits(state);
  const level = Math.floor(xp / 200) + 1;
  const levelProgress = xp % 200 / 200 * 100;
  const achievements = [
    { icon: Rocket, title: 'Первый шаг', text: 'Открой свой первый урок', done: completed > 0 },
    { icon: Code2, title: 'Практик', text: 'Реши первую задачу', done: solved > 0 },
    { icon: Flame, title: 'Серия', text: 'Занимайся 3 дня подряд', done: state.progress.streak >= 3 },
  ];
  return <div className="page-stack">
    <section className="hero-panel">
      <div className="hero-copy">
        <div className="hero-pill"><Sparkles size={13} /> ТВОЯ ПЕРВАЯ СТРОКА КОДА — ЗДЕСЬ</div>
        <h1>Программирование<br /><span>начинается с тебя.</span></h1>
        <p>Изучай Pascal в своём темпе: понятные уроки, практика и настоящий компилятор прямо в браузере.</p>
        <div className="hero-actions"><button className="btn btn-primary" onClick={() => { onSelectLesson(nextLesson.id); navigate('learn'); }}>Продолжить обучение <ArrowRight size={16} /></button><button className="btn btn-ghost-light" onClick={() => navigate('editor')}><Code2 size={16} /> Открыть редактор</button></div>
        <div className="hero-trust"><span><Check size={13} /> Бесплатно</span><span><Check size={13} /> Без регистрации</span><span><Check size={13} /> Данные на устройстве</span></div>
      </div>
      <div className="hero-visual" aria-hidden="true">
        <div className="hero-grid" />
        <div className="hero-orb orb-one" /><div className="hero-orb orb-two" />
        <div className="code-float-card"><div className="code-card-top"><span /><span /><span /><small>hello.pas</small></div><pre><span className="syntax-purple">program</span> <span className="syntax-blue">Hello</span>;{ '\n' }<span className="syntax-purple">begin</span>{ '\n' }  <span className="syntax-cyan">Writeln</span>(<span className="syntax-green">'Hello, world!'</span>);{ '\n' }<span className="syntax-purple">end</span>.</pre><div className="code-run-status"><span className="status-check"><Code2 size={11} /></span> Образец кода · Pascal</div></div>
        <div className="hero-chip chip-top"><Zap size={14} /> Учись на практике</div><div className="hero-chip chip-bottom"><ShieldCheck size={14} /> Всё локально</div>
      </div>
      <div className="hero-corner-glow" />
    </section>

    <section className="stats-grid">
      <div className="stat-card"><div className="stat-icon stat-violet"><BookOpen size={19} /></div><div><span>Уроки пройдены</span><strong>{completed}<small> / {allLessons.length}</small></strong><div className="stat-progress"><i style={{ width: `${percent}%` }} /></div></div><div className="stat-side-label">{percent}%</div></div>
      <div className="stat-card"><div className="stat-icon stat-blue"><Code2 size={19} /></div><div><span>Решено задач</span><strong>{solved}<small> / {practiceTasks.length}</small></strong><div className="stat-note">Продолжай практиковаться</div></div></div>
      <div className="stat-card"><div className="stat-icon stat-orange"><Flame size={19} /></div><div><span>Дней подряд</span><strong>{state.progress.streak}<small> дн.</small></strong><div className="stat-note">Маленький шаг каждый день</div></div></div>
      <div className="stat-card stat-progress-card"><div><span>Программа курса</span><strong>{percent}%</strong><div className="stat-note">Общий прогресс обучения</div></div><ProgressRing value={percent} /></div>
    </section>

    <div className="dashboard-daily-grid">
      <section className="surface-card daily-challenge-card">
        <div className="daily-challenge-top"><span><Zap size={14} /> ЗАДАНИЕ ДНЯ</span><span className="soft-tag">{dailyTask.level}</span></div>
        <h2>{dailyTask.title}</h2>
        <p>{dailyTask.prompt}</p>
        <div className="daily-challenge-footer"><span>{dailyTask.description}</span><button className="btn btn-primary" onClick={() => onOpenTask(dailyTask.starter, { id: dailyTask.id, expected: dailyTask.expected, title: dailyTask.title, prompt: dailyTask.prompt, hint: dailyTask.hint, input: dailyTask.input })}>Решить задачу <ArrowRight size={14} /></button></div>
      </section>
      <section className="surface-card xp-level-card">
        <div className="xp-level-top"><div><span className="eyebrow">ТВОЙ УРОВЕНЬ</span><h2>Уровень {level}</h2></div><div className="xp-level-icon"><Trophy size={20} /></div></div>
        <div className="xp-total"><strong>{xp}</strong><span>КОДИТЫ</span><small> / {level * 200} до следующего уровня</small></div>
        <div className="xp-progress"><i style={{ width: `${levelProgress}%` }} /></div>
        <p>Уроки, решённые задачи и серия занятий приносят опыт.</p>
      </section>
    </div>

    <div className="dashboard-lower-grid">
      <section className="surface-card continue-card">
        <div className="card-heading"><div><div className="eyebrow">ТВОЙ СЛЕДУЮЩИЙ ШАГ</div><h2>Продолжить обучение</h2></div><span className="soft-tag">{nextLesson.duration}</span></div>
        <div className="continue-content"><div className={`module-emblem accent-${continueModule.accent}`}><BookMarked size={23} /></div><div className="continue-copy"><span className="muted-label">{continueModule.title}</span><h3>{nextLesson.title}</h3><p>{nextLesson.description}</p></div><button className="round-arrow" onClick={() => { onSelectLesson(nextLesson.id); navigate('learn'); }} aria-label="Открыть следующий урок"><ArrowRight size={18} /></button></div>
        <div className="continue-footer"><span><span className="tiny-dot" /> {completed} уроков завершено</span><button className="text-action" onClick={() => navigate('learn')}>Все уроки <ArrowRight size={14} /></button></div>
      </section>
      <section className="surface-card achievements-preview">
        <div className="card-heading"><div><div className="eyebrow">МОТИВАЦИЯ</div><h2>Ближайшие достижения</h2></div><button className="text-action" onClick={() => navigate('achievements')}>Все <ArrowRight size={14} /></button></div>
        <div className="achievement-mini-list">{achievements.map(({ icon: Icon, title, text, done }) => <div className={`achievement-mini ${done ? 'is-done' : ''}`} key={title}><div className="mini-achieve-icon"><Icon size={16} /></div><div><strong>{title}</strong><span>{text}</span></div><span className="mini-achieve-state">{done ? <CheckCircle2 size={17} /> : <LockKeyhole size={15} />}</span></div>)}</div>
      </section>
    </div>

    <section className="modules-section">
      <div className="card-heading"><div><div className="eyebrow">МАРШРУТ ОБУЧЕНИЯ</div><h2>Выбери тему и начни</h2></div><button className="text-action" onClick={() => navigate('learn')}>Все разделы <ArrowRight size={14} /></button></div>
      <div className="module-grid">{modules.slice(0, 4).map((item, index) => {
        const done = item.lessons.filter((lesson) => state.progress.completedLessons.includes(lesson.id)).length;
        return <button className="module-card" key={item.id} onClick={() => { onSelectLesson(item.lessons[0].id); navigate('learn'); }}><div className={`module-emblem accent-${item.accent}`}>{index === 0 ? <Rocket size={20} /> : index === 1 ? <MessageSquare size={20} /> : index === 2 ? <Braces size={20} /> : <Calculator size={20} />}</div><div className="module-card-meta"><span>{item.lessons.length} урока</span><span>{done}/{item.lessons.length}</span></div><h3>{item.title}</h3><p>{item.subtitle}</p><div className="module-bar"><i style={{ width: `${(done / item.lessons.length) * 100}%` }} /></div></button>;
      })}</div>
    </section>
  </div>;
}

function LessonCheckpoint({ checkpoint }: { checkpoint: { question: string; options: string[]; correctIndex: number; explanation: string } }) {
  const [answer, setAnswer] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const correct = answer === checkpoint.correctIndex;
  return <section className="lesson-checkpoint">
    <div className="lesson-section-label">БЫСТРАЯ ПРОВЕРКА</div>
    <h2>Понял тему?</h2>
    <p className="checkpoint-question">{checkpoint.question}</p>
    <div className="checkpoint-options">{checkpoint.options.map((option, index) => <button key={option} disabled={submitted} className={`checkpoint-option ${answer === index ? 'selected' : ''} ${submitted && index === checkpoint.correctIndex ? 'correct' : ''} ${submitted && answer === index && !correct ? 'incorrect' : ''}`} onClick={() => setAnswer(index)}><span>{String.fromCharCode(65 + index)}</span>{option}{submitted && index === checkpoint.correctIndex && <Check size={16} />}</button>)}</div>
    {submitted ? <div className={`checkpoint-feedback ${correct ? 'is-correct' : 'is-wrong'}`}><strong>{correct ? 'Верно!' : 'Пока не совсем.'}</strong><p>{checkpoint.explanation}</p><button className="text-action" onClick={() => { setAnswer(null); setSubmitted(false); }}><RotateCcw size={14} /> Попробовать ещё раз</button></div> : <button className="btn btn-primary checkpoint-submit" disabled={answer === null} onClick={() => setSubmitted(true)}>Проверить ответ <ArrowRight size={15} /></button>}
  </section>;
}

function LearnPage({ state, onComplete, selectedLesson, setSelectedLesson, navigateEditor }: {
  state: AppState; onComplete: (lessonId: string) => void; selectedLesson: string | null; setSelectedLesson: (id: string | null) => void; navigateEditor: (code: string, task?: EditorTaskContext) => void;
}) {
  const activeLesson = allLessons.find((lesson) => lesson.id === selectedLesson) ?? null;
  const activeModule = activeLesson ? modules.find((item) => item.id === activeLesson.moduleId) : null;
  const [expandedModules, setExpandedModules] = useState<string[]>(['basics']);
  const [showGlossary, setShowGlossary] = useState(false);
  const [glossaryQuery, setGlossaryQuery] = useState('');
  const completed = state.progress.completedLessons.length;
  const toggleModule = (id: string) => setExpandedModules((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  const visibleGlossary = pascalGlossary.filter((item) => `${item.term} ${item.translation} ${item.meaning}`.toLowerCase().includes(glossaryQuery.toLowerCase().trim()));

  if (activeLesson && activeModule) {
    const lessonIndex = allLessons.findIndex((lesson) => lesson.id === activeLesson.id);
    const next = allLessons[lessonIndex + 1];
    const isDone = state.progress.completedLessons.includes(activeLesson.id);
    return <div className="page-stack">
      <button className="back-link" onClick={() => setSelectedLesson(null)}><ArrowLeft size={15} /> Все разделы</button>
      <div className="lesson-layout">
        <aside className="lesson-sidebar surface-card"><div className="eyebrow">ПРОГРАММА КУРСА</div><div className="lesson-nav-title">{activeModule.title}</div>{activeModule.lessons.map((lesson, index) => <button key={lesson.id} onClick={() => setSelectedLesson(lesson.id)} className={`lesson-nav-item ${lesson.id === activeLesson.id ? 'active' : ''}`}><span className="lesson-nav-number">{state.progress.completedLessons.includes(lesson.id) ? <Check size={12} /> : String(index + 1).padStart(2, '0')}</span><span>{lesson.title}</span></button>)}<div className="lesson-sidebar-progress"><span>Твой прогресс</span><strong>{Math.round((activeModule.lessons.filter((lesson) => state.progress.completedLessons.includes(lesson.id)).length / activeModule.lessons.length) * 100)}%</strong><div className="module-bar"><i style={{ width: `${(activeModule.lessons.filter((lesson) => state.progress.completedLessons.includes(lesson.id)).length / activeModule.lessons.length) * 100}%` }} /></div></div></aside>
        <article className="lesson-article">
          <div className="lesson-meta"><span className="soft-tag">{activeModule.title}</span><span><Activity size={14} /> {activeLesson.duration}</span><span>Урок {lessonIndex + 1} из {allLessons.length}</span></div>
          <div className="lesson-jump-nav lesson-mode-switch" aria-label="Переключение между уроком и практикой"><button onClick={() => document.getElementById('lesson-material')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}><BookOpen size={14} /> Урок</button><button onClick={() => document.getElementById('lesson-practice')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}><ClipboardCheck size={14} /> Практика</button><button onClick={() => navigateEditor(activeLesson.code, { id: `lesson-${activeLesson.id}`, expected: '', title: `Практика: ${activeLesson.title}`, prompt: activeLesson.task, hint: activeLesson.recap.join(' ') })}><Code2 size={14} /> Редактор</button></div>
          <div className="lesson-title-row"><div><div className="lesson-kicker">ТЕОРИЯ + ПРИМЕРЫ + ПРАКТИКА</div><h1>{activeLesson.title}</h1><p className="lesson-intro">{activeLesson.description}</p></div><div className="lesson-number-stamp">{String(lessonIndex + 1).padStart(2, '0')}<small>УРОК</small></div></div>
          <section className="lesson-objectives"><div className="lesson-section-label">ПОСЛЕ УРОКА ТЫ СМОЖЕШЬ</div><div className="lesson-objective-grid">{activeLesson.objectives.map((objective) => <div className="lesson-objective" key={objective}><CheckCircle2 size={16} /><span>{objective}</span></div>)}</div></section>
          <div id="lesson-material" className="lesson-content-sections">{activeLesson.sections.map((section, index) => <section className="lesson-explain-section" key={section.title}><div className="lesson-explain-number">{String(index + 1).padStart(2, '0')}</div><div><h2>{section.title}</h2>{section.paragraphs.map((paragraph, paragraphIndex) => <p key={paragraphIndex}>{paragraph}</p>)}</div></section>)}</div>
          <section className="lesson-walkthrough"><div className="lesson-section-heading"><div><div className="lesson-section-label">РАЗБОР ПО ШАГАМ</div><h2>Как это работает</h2></div><span>{activeLesson.walkthrough.length} шага</span></div><div className="lesson-step-list">{activeLesson.walkthrough.map((step, index) => <div className="lesson-step" key={step.title}><span className="lesson-step-number">{String(index + 1).padStart(2, '0')}</span><div><strong>{step.title}</strong><p>{step.detail}</p></div></div>)}</div></section>
          <section className="lesson-code-card"><div className="lesson-code-top"><span><Terminal size={15} /> ПРИМЕР ПРОГРАММЫ</span><button onClick={() => navigateEditor(activeLesson.code)}><Code2 size={14} /> Открыть в редакторе</button></div><pre>{activeLesson.code}</pre><div className="lesson-code-notes"><div className="lesson-section-label">РАЗБОР КОДА</div>{activeLesson.codeNotes.map((note, index) => <div className="lesson-code-note" key={`${note.code}-${index}`}><code>{note.code}</code><p>{note.meaning}</p></div>)}</div></section>
          <section className="lesson-mistakes"><div className="lesson-section-label">ЧТО ЧАЩЕ ВСЕГО ПУТАЮТ</div><h2>Типичные ошибки</h2>{activeLesson.mistakes.map((mistake, index) => <div className="lesson-mistake" key={`${mistake.wrong}-${index}`}><div><span>НЕПРАВИЛЬНО</span><code>{mistake.wrong}</code></div><div><span>ПРАВИЛЬНО</span><code>{mistake.correct}</code><p>{mistake.reason}</p></div></div>)}</section>
          <LessonCheckpoint key={activeLesson.id} checkpoint={activeLesson.checkpoint} />
          <section className="lesson-recap"><div className="lesson-section-label">ЗАПОМНИ</div><h2>Короткий итог</h2><ul>{activeLesson.recap.map((item) => <li key={item}><Check size={15} />{item}</li>)}</ul></section>
          <div id="lesson-practice" className="lesson-task"><div className="lesson-task-icon"><Lightbulb size={18} /></div><div><div className="lesson-section-label">ТВОЯ ОЧЕРЕДЬ</div><strong>Самостоятельное задание</strong><p>{activeLesson.task}</p><button className="text-action" onClick={() => navigateEditor(activeLesson.code, { id: `lesson-${activeLesson.id}`, expected: '', title: `Практика: ${activeLesson.title}`, prompt: activeLesson.task, hint: activeLesson.recap.join(' ') })}>Открыть задание в редакторе <ArrowRight size={14} /></button></div></div>
          <div className="lesson-complete-row"><div>{isDone ? <span className="complete-label"><CheckCircle2 size={16} /> Урок завершён</span> : <span className="muted-label">Пройди проверку и попробуй задание, затем отметь урок</span>}</div><div className="lesson-nav-actions">{lessonIndex > 0 && <button className="btn btn-secondary" onClick={() => setSelectedLesson(allLessons[lessonIndex - 1].id)}><ArrowLeft size={15} /> Предыдущий</button>}{next && <button className="btn btn-secondary" onClick={() => setSelectedLesson(next.id)}>Следующий <ArrowRight size={15} /></button>}<button className={`btn ${isDone ? 'btn-completed' : 'btn-primary'}`} onClick={() => onComplete(activeLesson.id)} disabled={isDone}>{isDone ? <><Check size={16} /> Пройдено</> : <><CheckCircle2 size={16} /> Завершить урок</>}</button></div></div>
        </article>
      </div>
    </div>;
  }

  return <div className="page-stack">
    <SectionHeading eyebrow="ТВОЯ БАЗА ЗНАНИЙ" title="Обучение Pascal" description="Двигайся от первых команд к полноценным программам. Каждый урок можно открыть в любой момент." right={<div className="learning-progress-pill"><ProgressRing value={Math.round((completed / allLessons.length) * 100)} /><div><strong>{completed} из {allLessons.length}</strong><span>уроков пройдено</span></div></div>} />
    <div className="course-banner"><div><div className="hero-pill"><GraduationCap size={13} /> ПЛАН ОБУЧЕНИЯ</div><h2>От первых строк до уверенного кода</h2><p>{modules.length} тематических блоков · {allLessons.length} подробных уроков · практика после каждой темы</p></div><div className="course-banner-stats"><span><strong>{allLessons.length}</strong> уроков</span><span><strong>~5,5 ч</strong> обучения</span><span><strong>100%</strong> бесплатно</span></div></div>
    <section className={`glossary-panel surface-card ${showGlossary ? 'open' : ''}`}>
      <button className="glossary-toggle" onClick={() => setShowGlossary((value) => !value)} aria-expanded={showGlossary}><span className="glossary-icon"><BookMarked size={19} /></span><span><strong>Английские слова Pascal</strong><small>Мини-словарь команд и ключевых слов · {pascalGlossary.length} терминов</small></span><ChevronDown size={18} className={showGlossary ? 'rotated' : ''} /></button>
      {showGlossary && <div className="glossary-content"><input aria-label="Поиск по словарю Pascal" value={glossaryQuery} onChange={(event) => setGlossaryQuery(event.target.value)} placeholder="Найти слово: begin, writeln, integer…" /><div className="glossary-grid">{visibleGlossary.map((item) => <div className="glossary-item" key={item.term}><div><code>{item.term}</code><strong>{item.translation}</strong></div><p>{item.meaning}</p><small>{item.example}</small></div>)}</div>{visibleGlossary.length === 0 && <p className="glossary-empty">По этому запросу ничего не найдено.</p>}</div>}
    </section>
    <div className="course-list">{modules.map((item, moduleIndex) => {
      const done = item.lessons.filter((lesson) => state.progress.completedLessons.includes(lesson.id)).length;
      const expanded = expandedModules.includes(item.id);
      const icons = [Rocket, MessageSquare, Braces, Calculator, GitBranch, Repeat, Grid3X3, Workflow, Sparkles];
      const Icon = icons[moduleIndex] ?? Sparkles;
      return <section className={`course-module surface-card ${expanded ? 'expanded' : ''}`} key={item.id}>
        <button className="course-module-head" onClick={() => toggleModule(item.id)} aria-expanded={expanded}><div className={`module-emblem accent-${item.accent}`}><Icon size={20} /></div><div className="course-module-copy"><div className="course-module-kicker">МОДУЛЬ {String(moduleIndex + 1).padStart(2, '0')}</div><h3>{item.title}</h3><p>{item.subtitle}</p></div><div className="course-module-progress"><strong>{done}/{item.lessons.length}</strong><span>уроков</span><div className="module-bar"><i style={{ width: `${(done / item.lessons.length) * 100}%` }} /></div></div><ChevronDown className={`module-chevron ${expanded ? 'rotated' : ''}`} size={18} /></button>
        <AnimatePresence initial={false}>{expanded && <motion.div className="course-lessons" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: .22 }}>{item.lessons.map((lesson, lessonIndex) => {
          const isDone = state.progress.completedLessons.includes(lesson.id);
          return <button className="course-lesson-row" key={lesson.id} onClick={() => setSelectedLesson(lesson.id)}><span className={`course-lesson-number ${isDone ? 'done' : ''}`}>{isDone ? <Check size={13} /> : `${moduleIndex + 1}.${lessonIndex + 1}`}</span><span className="course-lesson-title"><strong>{lesson.title}</strong><small>{lesson.description}</small></span><span className="course-lesson-time">{lesson.duration}</span><ChevronRight size={16} /></button>;
        })}</motion.div>}</AnimatePresence>
      </section>;
    })}</div>
  </div>;
}

function PracticePage({ state, onQuizComplete, openEditor }: { state: AppState; onQuizComplete: (score: number, total: number) => void; openEditor: (code: string, task?: EditorTaskContext) => void }) {
  const [mode, setMode] = useState<'tasks' | 'quiz'>('tasks');
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [taskOpen, setTaskOpen] = useState<string | null>(null);
  const [taskQuery, setTaskQuery] = useState('');
  const [taskLevel, setTaskLevel] = useState('Все');
  const visibleTasks = practiceTasks.filter((task) =>
    (taskLevel === 'Все' || task.level === taskLevel) &&
    `${task.title} ${task.description} ${task.prompt}`.toLowerCase().includes(taskQuery.toLowerCase().trim()),
  );
  const score = quizQuestions.reduce((sum, item, index) => sum + (answers[index] === item.answer ? 1 : 0), 0);
  const submitQuiz = () => {
    if (Object.keys(answers).length !== quizQuestions.length) return;
    setQuizSubmitted(true);
    onQuizComplete(score, quizQuestions.length);
  };
  const resetQuiz = () => { setAnswers({}); setQuizSubmitted(false); };
  return <div className="page-stack">
    <SectionHeading eyebrow="ЗАКРЕПИ ЗНАНИЯ" title="Практика" description="Решай небольшие задачи и проверяй, насколько хорошо понял материал." />
    <div className="segmented-tabs"><button className={mode === 'tasks' ? 'active' : ''} onClick={() => setMode('tasks')}><Code2 size={16} /> Задачи <span>{practiceTasks.length}</span></button><button className={mode === 'quiz' ? 'active' : ''} onClick={() => setMode('quiz')}><ClipboardCheck size={16} /> Мини-тест <span>{quizQuestions.length}</span></button></div>
    {mode === 'tasks' ? <><div className="practice-filter-bar"><input aria-label="Поиск задач" placeholder="Найти задачу или тему…" value={taskQuery} onChange={(event) => setTaskQuery(event.target.value)} /><div className="practice-level-filter">{['Все', 'Начальный', 'Средний', 'Сложный'].map((level) => <button key={level} className={taskLevel === level ? 'active' : ''} onClick={() => setTaskLevel(level)}>{level}</button>)}</div><span>{visibleTasks.length} из {practiceTasks.length} задач</span></div><div className="practice-grid">{visibleTasks.map((task, index) => {
      const solved = state.progress.solvedTasks.includes(task.id);
      const expanded = taskOpen === task.id;
      return <section className={`practice-card surface-card ${expanded ? 'practice-expanded' : ''}`} data-task-id={task.id} data-solved={solved ? 'true' : 'false'} key={task.id}><div className="practice-card-top"><span className={`task-level ${task.level === 'Средний' ? 'level-mid' : task.level === 'Сложный' ? 'level-hard' : ''}`}>{task.level}</span><span className="task-number">ЗАДАЧА 0{index + 1}</span></div><h3>{task.title}</h3><div className="practice-topic">{task.description}</div><p>{task.prompt}</p><div className="practice-card-actions"><button className="btn btn-secondary" onClick={() => setTaskOpen(expanded ? null : task.id)}>{expanded ? 'Свернуть' : 'Подробнее'} <ChevronDown size={14} /></button><button className="btn btn-primary" onClick={() => openEditor(task.starter, { id: task.id, expected: task.expected, title: task.title, prompt: task.prompt, hint: task.hint, input: task.input })}><Code2 size={15} /> Решить</button></div>{expanded && <div className="task-hint"><Lightbulb size={15} /><span>{task.hint}</span></div>}{solved && <div className="task-solved-tag"><CheckCircle2 size={14} /> Решено</div>}</section>;
    })}</div></> : <section className="quiz-panel surface-card"><div className="quiz-head"><div><div className="eyebrow">ПРОВЕРКА ЗНАНИЙ</div><h2>Основы Pascal</h2><p>Ответь на {quizQuestions.length} вопросов. Выбери один вариант в каждом задании.</p></div><div className="quiz-score-badge"><ClipboardCheck size={18} /><strong>{Object.keys(answers).length}/{quizQuestions.length}</strong><span>ответов</span></div></div><div className="quiz-questions">{quizQuestions.map((item, index) => <div className="quiz-question" key={index}><div className="question-title"><span>{String(index + 1).padStart(2, '0')}</span><strong>{item.question}</strong>{quizSubmitted && <b className={answers[index] === item.answer ? 'correct' : 'incorrect'}>{answers[index] === item.answer ? 'Верно' : 'Ошибка'}</b>}</div><div className="quiz-options">{item.options.map((option, optionIndex) => <button key={option} disabled={quizSubmitted} className={`quiz-option ${answers[index] === optionIndex ? 'selected' : ''} ${quizSubmitted && optionIndex === item.answer ? 'correct-answer' : ''}`} onClick={() => setAnswers((current) => ({ ...current, [index]: optionIndex }))}><span className="quiz-radio">{String.fromCharCode(65 + optionIndex)}</span>{option}{quizSubmitted && optionIndex === item.answer && <Check size={15} />}</button>)}</div>{quizSubmitted && <div className="quiz-explanation"><Lightbulb size={14} /> {item.explanation}</div>}</div>)}</div><div className="quiz-footer">{quizSubmitted ? <><div className="quiz-result"><strong>{score} / {quizQuestions.length}</strong><span>{score === quizQuestions.length ? 'Отличный результат!' : 'Тест завершён. Повтори ошибки и попробуй снова.'}</span></div><button className="btn btn-secondary" onClick={resetQuiz}><RotateCcw size={15} /> Повторить тест</button></> : <><span className="muted-label">{quizQuestions.length - Object.keys(answers).length} вопросов осталось</span><button className="btn btn-primary" disabled={Object.keys(answers).length !== quizQuestions.length} onClick={submitQuiz}>Проверить ответы <ArrowRight size={15} /></button></>}</div></section>}
  </div>;
}

function CodeEditor({ state, updatePrograms, onToast, onTaskSolved, onDraftSave, onOpenLesson }: { state: AppState; updatePrograms: (programs: SavedProgram[]) => void; onToast: (message: string, type?: 'success' | 'error' | 'info') => void; onTaskSolved: (id: string) => void | Promise<void>; onDraftSave: (name: string, code: string) => void; onOpenLesson: (lessonId: string) => void }) {
  const [code, setCode] = useState(() => { try { const queued = sessionStorage.getItem('pascal-academy-editor-code'); const parsed = queued ? JSON.parse(queued) as { code?: string } : null; if (queued) sessionStorage.removeItem('pascal-academy-editor-code'); return parsed?.code || state.progress.draftProgram?.code || queued || starterCode; } catch { return state.progress.draftProgram?.code || starterCode; } });
  const [programName, setProgramName] = useState(() => state.progress.draftProgram?.name || 'Моя первая программа');
  const [output, setOutput] = useState<RunOutput[]>([]);
  const [stdin, setStdin] = useState(() => { try { const value = sessionStorage.getItem('pascal-academy-editor-input') || ''; sessionStorage.removeItem('pascal-academy-editor-input'); return value; } catch { return ''; } });
  const [stdinReady, setStdinReady] = useState(false);
  const [diagnosticLine, setDiagnosticLine] = useState<number | null>(null);
  const [consecutiveErrors, setConsecutiveErrors] = useState(() => { try { return Number(sessionStorage.getItem('pascal-academy-consecutive-errors')) || 0; } catch { return 0; } });
  useEffect(() => { try { sessionStorage.setItem('pascal-academy-consecutive-errors', String(consecutiveErrors)); } catch { /* Optional session counter. */ } }, [consecutiveErrors]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [suggestionStart, setSuggestionStart] = useState<number | null>(null);
  const [selectedSuggestionIndex, setSelectedSuggestionIndex] = useState(0);
  const [showTaskHint, setShowTaskHint] = useState(false);
  const [editorPreferences] = useState(() => {
    try {
      return {
        autocomplete: localStorage.getItem('pascal-academy-autocomplete') !== 'false',
        syntaxHighlight: localStorage.getItem('pascal-academy-syntax-highlight') !== 'false',
        fontSize: Math.min(20, Math.max(10, Number(localStorage.getItem('pascal-academy-editor-font-size')) || 14)),
      };
    } catch { return { autocomplete: true, syntaxHighlight: true, fontSize: 14 }; }
  });
  const [compilerStatus, setCompilerStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [compilerVersion, setCompilerVersion] = useState('');
  const [busy, setBusy] = useState(false);
  const [activeTab, setActiveTab] = useState<'output' | 'diagnostics'>('output');
  const [showSaved, setShowSaved] = useState(false);
  const [showSnippets, setShowSnippets] = useState(false);
  const [showCompilerNote, setShowCompilerNote] = useState(false);
  const [activeTask, setActiveTask] = useState<EditorTaskContext | null>(() => { try { const raw = sessionStorage.getItem('pascal-academy-active-task'); if (!raw) return null; sessionStorage.removeItem('pascal-academy-active-task'); return JSON.parse(raw) as EditorTaskContext; } catch { return null; } });
  const providerRef = useRef<Pas2JsWasmProvider | null>(null);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const lineCount = Math.max(1, code.split('\n').length);

  useEffect(() => {
    const provider = new Pas2JsWasmProvider();
    providerRef.current = provider;
    setCompilerStatus('loading');
    provider.compile("program Init; begin Writeln('ready'); end.").then((result) => {
      if (!result.js || (typeof result.exitCode === 'number' && result.exitCode !== 0)) {
        throw new Error(result.diagnostics.trim() || 'Проверочная программа не прошла компиляцию.');
      }
      setCompilerVersion(result.version || '3.3.1');
      setCompilerStatus('ready');
    }).catch((error) => {
      setCompilerStatus('error');
      setOutput([{ type: 'stderr', text: error instanceof Error ? error.message : 'Компилятор недоступен.' }]);
    });
    return () => { provider.dispose(); providerRef.current = null; };
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => onDraftSave(programName, code), 650);
    return () => window.clearTimeout(timeout);
  }, [code, programName, onDraftSave]);

  const run = async () => {
    if (busy) return;
    if (hasConsoleInput(code) && !stdinReady) {
      onToast('Для Read/ReadLn заполни входные данные и нажми «Применить ввод».', 'info');
      return;
    }
    if (code.trim().length === 0) { onToast('Добавь код перед запуском.', 'info'); return; }
    if (new TextEncoder().encode(code).byteLength > 50_000) { onToast('Лимит исходного кода — 50 КБ.', 'error'); return; }
    const provider = providerRef.current;
    if (!provider) { onToast('Компилятор ещё не готов.', 'info'); return; }
    setBusy(true); setOutput([]); setActiveTab('output'); setDiagnosticLine(null); setSuggestions([]);
    setOutput([{ type: 'stdout', text: 'Компиляция...' }]);
    try {
      const adapted = adaptConsoleInput(code, stdin);
      const result = await provider.compile(adapted.source);
      const diagnostics = (result.parsedDiagnostics ?? []).filter((item) => item.severity === 'error' || item.severity === 'fatal');
      const firstDiagnostic = diagnostics[0] as Record<string, unknown> | undefined;
      const parsedLine = Number(firstDiagnostic?.line ?? firstDiagnostic?.row ?? firstDiagnostic?.lineNumber);
      const errorLine = Number.isInteger(parsedLine) && parsedLine > 0 ? parsedLine : extractDiagnosticLine(result.diagnostics);
      if (!result.js || diagnostics.length > 0 || (typeof result.exitCode === 'number' && result.exitCode !== 0)) setDiagnosticLine(errorLine);
      if (!result.js || diagnostics.length > 0 || (typeof result.exitCode === 'number' && result.exitCode !== 0)) {
        setConsecutiveErrors((value) => value + 1);
        const lines = result.diagnostics.trim().split('\n').filter(Boolean);
        setOutput([{ type: 'stderr', text: lines.slice(-14).join('\n') || 'Компиляция завершилась с ошибкой.' }]);
        setActiveTab('diagnostics');
        setBusy(false);
        return;
      }
      setOutput([{ type: 'stdout', text: `Компиляция успешна · pas2js ${result.version || compilerVersion}` }]);
      const runLines: RunOutput[] = [];
      await executeCompiledProgram(result.js, (item) => { runLines.push(item); setOutput((current) => [...current.filter((entry) => entry.text !== 'Компиляция...'), item]); }, 2500);
      setOutput((current) => current.filter((item) => item.text !== 'Компиляция...'));
      if (activeTask?.expected) {
        const actual = runLines.filter((line) => line.type === 'stdout').map((line) => line.text.trim()).join('\n');
        if (actual.split('\n').some((line) => line.trim() === activeTask.expected.trim())) {
          setConsecutiveErrors(0);
          await onTaskSolved(activeTask.id);
          onToast('Задача выполнена: ожидаемый результат найден в выводе.', 'success');
          setActiveTask(null);
        } else {
          setConsecutiveErrors((value) => value + 1);
          onToast('Код запущен, но ожидаемый результат пока не найден в выводе.', 'info');
        }
      } else {
        setConsecutiveErrors(0);
      }
    } catch (error) {
      setConsecutiveErrors((value) => value + 1);
      const message = error instanceof Error ? error.message : 'Неизвестная ошибка компилятора.';
      setOutput([{ type: 'stderr', text: message }]);
      setDiagnosticLine(extractDiagnosticLine(message));
      if (/компилятор|worker|wasm/i.test(message)) setCompilerStatus('error');
    } finally { setBusy(false); }
  };

  const saveProgram = () => {
    const existing = state.progress.savedPrograms.find((item) => item.name === programName.trim());
    const program = existing ? { ...existing, code, updatedAt: new Date().toISOString() } : makeProgram(programName, code);
    updatePrograms(existing ? state.progress.savedPrograms.map((item) => item.id === existing.id ? program : item) : [program, ...state.progress.savedPrograms]);
    onToast('Программа сохранена на этом устройстве.', 'success');
  };

  const loadProgram = (program: SavedProgram) => { setProgramName(program.name); setCode(program.code); setShowSaved(false); setOutput([]); setDiagnosticLine(null); setStdinReady(false); setSuggestions([]); };
  const insertSnippet = (snippet: string) => {
    const editor = editorRef.current;
    if (!editor) { setCode((value) => `${value}\n${snippet}`); return; }
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    const updated = `${code.slice(0, start)}${snippet}${code.slice(end)}`;
    setCode(updated);
    requestAnimationFrame(() => { editor.focus(); editor.setSelectionRange(start + snippet.length, start + snippet.length); });
  };
  const acceptSuggestion = (value: string) => {
    const editor = editorRef.current;
    const start = suggestionStart;
    if (!editor || start === null) return;
    const end = editor.selectionStart;
    const updated = code.slice(0, start) + value + code.slice(end);
    setCode(updated);
    setSuggestions([]);
    setSuggestionStart(null);
    setSelectedSuggestionIndex(0);
    setDiagnosticLine(null);
    setStdinReady(false);
    requestAnimationFrame(() => { editor.focus(); editor.setSelectionRange(start + value.length, start + value.length); });
  };
  const updateSuggestions = (value: string, caret: number) => {
    if (!editorPreferences.autocomplete) { setSuggestions([]); setSelectedSuggestionIndex(0); setSuggestionStart(null); return; }
    const match = /([A-Za-z_]\w*)$/.exec(value.slice(0, caret));
    if (!match || match[1].length < 2) { setSuggestions([]); setSelectedSuggestionIndex(0); setSuggestionStart(null); return; }
    const query = match[1].toLowerCase();
    const found = pascalCompletions.filter((item) => item.toLowerCase().startsWith(query) && item.toLowerCase() !== query).slice(0, 7);
    setSuggestions(found);
    setSelectedSuggestionIndex(0);
    setSuggestionStart(found.length ? caret - match[1].length : null);
  };
  const applyInput = () => {
    try {
      const adapted = adaptConsoleInput(code, stdin);
      if (adapted.count === 0) { onToast('В коде не найдено поддерживаемых вызовов Read или ReadLn.', 'info'); return; }
      setStdinReady(true);
      onToast(`Ввод проверен: подготовлено значений — ${adapted.count}.`, 'success');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Не удалось проверить входные данные.';
      const inputLine = code.split('\n').findIndex((line) => /\bread(?:ln)?\s*\(/i.test(line));
      setDiagnosticLine(extractDiagnosticLine(message) ?? (inputLine >= 0 ? inputLine + 1 : null));
      setConsecutiveErrors((value) => value + 1);
      setActiveTab('output');
      onToast(message, 'error');
    }
  };
  const handleEditorKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); void run(); return; }
    if (suggestions.length > 0 && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      setSelectedSuggestionIndex((current) => (current + direction + suggestions.length) % suggestions.length);
      return;
    }
    if (suggestions.length > 0 && (event.key === 'Tab' || event.key === 'Enter')) {
      event.preventDefault();
      acceptSuggestion(suggestions[selectedSuggestionIndex] ?? suggestions[0]);
      return;
    }
    if (event.key === 'Escape') { setSuggestions([]); setSelectedSuggestionIndex(0); return; }
    if (event.key === 'Tab') { event.preventDefault(); insertSnippet('  '); return; }
    if (event.key === 'Enter') {
      event.preventDefault();
      const editor = editorRef.current;
      if (!editor) return;
      const start = editor.selectionStart;
      const end = editor.selectionEnd;
      const lineStart = code.lastIndexOf('\n', start - 1) + 1;
      const beforeCaret = code.slice(lineStart, start);
      const indent = beforeCaret.match(/^\s*/)?.[0] ?? '';
      const addIndent = /\b(begin|then|do|else|repeat)\s*$/i.test(beforeCaret.trim()) ? '  ' : '';
      const insertion = '\n' + indent + addIndent;
      setCode(code.slice(0, start) + insertion + code.slice(end));
      setSuggestions([]);
      setSelectedSuggestionIndex(0);
      setSuggestionStart(null);
      setStdinReady(false);
      requestAnimationFrame(() => { editor.focus(); editor.setSelectionRange(start + insertion.length, start + insertion.length); });
      return;
    }
  };
  const snippets = [
    { label: 'If / Else', code: 'if condition then\nbegin\n  // команды\nend\nelse\nbegin\n  // команды\nend;' },
    { label: 'For', code: 'for i := 1 to 10 do\nbegin\n  Writeln(i);\nend;' },
    { label: 'While', code: 'while condition do\nbegin\n  // команды\nend;' },
    { label: 'Procedure', code: 'procedure ShowMessage;\nbegin\n  Writeln(\'Hello!\');\nend;' },
    { label: 'Array', code: 'var\n  values: array[1..5] of integer;' },
  ];

  return <div className="page-stack editor-page">
    <SectionHeading eyebrow="PLAYGROUND" title="Редактор Pascal" description="Пиши код, компилируй его локально и смотри результат выполнения." right={<div className={`compiler-status compiler-${compilerStatus}`}><span />{compilerStatus === 'ready' ? `Компилятор готов · ${compilerVersion}` : compilerStatus === 'loading' ? 'Загрузка WASM-компилятора…' : compilerStatus === 'error' ? 'Ошибка компилятора' : 'Компилятор не запущен'}</div>} />
    <div className="compiler-security-note"><ShieldCheck size={16} /><span><strong>Локальное выполнение.</strong> Исходный код не отправляется на сервер. Компиляция и запуск выполняются в отдельных Worker; запуск изолирован sandbox iframe и ограничен по времени.</span><button onClick={() => setShowCompilerNote((value) => !value)}>{showCompilerNote ? 'Скрыть' : 'Подробнее'}</button></div>
    {showCompilerNote && <div className="compiler-note-detail">Используется Free Pascal pas2js 3.3.1 в WebAssembly. Для учебных программ Read(x), ReadLn(x), Read(a, b) и ReadLn(a, b) поддерживаются через поле входных данных. Значения подставляются перед компиляцией. Это ограниченный учебный адаптер, а не полноценный интерактивный stdin FPC. Ограничение времени выполнения — 2,5 секунды; размер исходника — 50 КБ.</div>}
    {activeTask && <section className="editor-task-brief surface-card"><div className="editor-task-brief-heading"><span><ClipboardCheck size={15} /> ЗАДАНИЕ В РЕДАКТОРЕ</span><button className="text-action" onClick={() => setShowTaskHint((value) => !value)}>{showTaskHint ? 'Скрыть подсказку' : 'Показать подсказку'} <Lightbulb size={14} /></button></div><h2>{activeTask.title || 'Практическое задание'}</h2><p>{activeTask.prompt || 'Выполни задание в редакторе и проверь результат.'}</p>{showTaskHint && activeTask.hint && <div className="editor-task-hint">{activeTask.hint}</div>}</section>}
    {consecutiveErrors >= 5 && <section className="editor-study-hint surface-card"><div><strong>Пять ошибок подряд</strong><p>Похоже, эту тему стоит повторить. Перечитай подходящий урок и попробуй снова.</p></div><button className="btn btn-secondary" onClick={() => { const line = diagnosticLine ? (code.split('\n')[diagnosticLine - 1] || '') : code; const topic = /\bread(?:ln)?\b/i.test(line) ? 'scalar-input' : /\barray\b|\[[^]]+\]/i.test(line) ? 'array-search' : /\b(for|while|repeat)\b/i.test(line) ? 'nested-loops-advanced' : /\b(if|and|or|not)\b/i.test(line) ? 'compound-conditions' : 'debugging'; onOpenLesson(topic); }}><BookOpen size={14} /> Перечитать урок</button><button className="icon-btn" aria-label="Скрыть подсказку" onClick={() => setConsecutiveErrors(0)}><X size={15} /></button></section>}
    <div className="editor-workspace">
      <div className="editor-main-panel surface-card">
        <div className="editor-toolbar"><div className="editor-file-label"><div className="file-icon"><FileCode2 size={16} /></div><div><strong>{programName || 'untitled.pas'}</strong><small>Pascal source · UTF-8</small></div></div><div className="editor-toolbar-actions"><button className={`editor-tool-btn ${showSnippets ? 'selected' : ''}`} onClick={() => setShowSnippets((value) => !value)}><Plus size={14} /> Вставки</button><button className={`editor-tool-btn ${showSaved ? 'selected' : ''}`} onClick={() => setShowSaved((value) => !value)}><BookMarked size={14} /> Мои файлы <span>{state.progress.savedPrograms.length}</span></button><button className="editor-tool-btn" onClick={saveProgram}><Save size={14} /> Сохранить</button></div></div>
        <div className="editor-name-row"><input aria-label="Название программы" value={programName} onChange={(event) => setProgramName(event.target.value)} maxLength={48} /><span>.pas</span><button className="icon-btn" aria-label="Сбросить пример" onClick={() => { setCode(starterCode); setProgramName('Моя первая программа'); setOutput([]); setDiagnosticLine(null); setStdinReady(false); setSuggestions([]); setActiveTask(null); setConsecutiveErrors(0); }}><RotateCcw size={15} /></button></div>
        {showSnippets && <div className="snippet-panel"><div className="snippet-panel-title">Быстрые вставки</div>{snippets.map((item) => <button key={item.label} onClick={() => insertSnippet(item.code)}>{item.label}<Plus size={13} /></button>)}</div>}
        {showSaved && <div className="saved-panel"><div className="snippet-panel-title">Сохранённые программы</div>{state.progress.savedPrograms.length === 0 ? <p>Пока нет сохранённых программ. Нажми «Сохранить», чтобы добавить текущий файл.</p> : state.progress.savedPrograms.map((item) => <div className="saved-program-row" key={item.id}><button onClick={() => loadProgram(item)}><FileCode2 size={15} /><span><strong>{item.name}</strong><small>Изменено {formatDate(item.updatedAt)}</small></span></button><button aria-label={`Удалить ${item.name}`} onClick={() => updatePrograms(state.progress.savedPrograms.filter((program) => program.id !== item.id))}><Trash2 size={14} /></button></div>)}</div>}
        <div className="editor-canvas">
          <div className="line-numbers" aria-hidden="true">{Array.from({ length: lineCount }, (_, index) => <span key={index} className={diagnosticLine === index + 1 ? 'error-line' : ''}>{index + 1}</span>)}</div>
          {editorPreferences.syntaxHighlight && <pre className="editor-highlight" aria-hidden="true" style={{ fontSize: editorPreferences.fontSize }}>{code.split('\n').map((line, index) => <span className={diagnosticLine === index + 1 ? 'highlight-line error-line' : 'highlight-line'} key={index}>{renderPascalLine(line)}{'\n'}</span>)}</pre>}
          <textarea ref={editorRef} aria-label="Редактор Pascal" spellCheck={false} autoCapitalize="off" autoCorrect="off" value={code} style={{ fontSize: editorPreferences.fontSize, height: `${Math.max(335, lineCount * editorPreferences.fontSize * 1.8 + 32)}px`, color: editorPreferences.syntaxHighlight ? 'transparent' : undefined, WebkitTextFillColor: editorPreferences.syntaxHighlight ? 'transparent' : undefined }} onChange={(event) => { setCode(event.target.value); setDiagnosticLine(null); setStdinReady(false); updateSuggestions(event.target.value, event.target.selectionStart); }} onKeyDown={handleEditorKeyDown} />
          {suggestions.length > 0 && <div className="editor-completions" role="listbox" aria-label="Подсказки Pascal">{suggestions.map((item, index) => <button key={item} type="button" role="option" aria-selected={selectedSuggestionIndex === index} className={selectedSuggestionIndex === index ? 'active' : ''} onMouseDown={(event) => event.preventDefault()} onClick={() => acceptSuggestion(item)}><Code2 size={13} /> {item}<span>{pascalKeywordSet.has(item.toLowerCase()) ? 'Ключевое слово' : pascalBuiltinSet.has(item.toLowerCase()) ? 'Команда / тип' : 'Pascal'} · Tab ↵</span></button>)}</div>}
        </div>
        <div className="editor-footer"><div><span className="editor-language-dot" /> Pascal</div><span>{code.length.toLocaleString('ru-RU')} / 50 000 символов</span><span>Строк: {lineCount}</span><span>UTF-8</span></div>
        <div className="stdin-panel"><div className="stdin-heading"><label htmlFor="pascal-stdin">Входные данные <span>ReadLn(age) — одно значение; ReadLn(a, b) — значения по порядку</span></label><button className={stdinReady ? 'input-apply-btn applied' : 'input-apply-btn'} onClick={applyInput}><CheckCircle2 size={14} /> {stdinReady ? 'Ввод применён' : 'Применить ввод'}</button></div><textarea id="pascal-stdin" value={stdin} onChange={(event) => { setStdin(event.target.value); setStdinReady(false); }} placeholder={'Например, для ReadLn(age):\n18\n\nДля ReadLn(a, b):\n12 34'} rows={3} /><small className="stdin-help">{stdinReady ? 'Данные готовы к следующему запуску. Изменение кода или ввода потребует повторного применения.' : 'После ввода нажми «Применить ввод», затем запускай программу.'}</small></div>
        <div className="editor-runbar"><div className="run-shortcut"><kbd>Ctrl</kbd> + <kbd>Enter</kbd> — запустить</div><button className="btn btn-run" disabled={busy || compilerStatus !== 'ready'} onClick={() => void run()}>{busy ? <><span className="spinner" /> Выполнение…</> : <><Play size={16} fill="currentColor" /> Запустить код</>}</button></div>
      </div>
      <div className="editor-output-panel surface-card"><div className="output-panel-head"><div className="output-tabs"><button className={activeTab === 'output' ? 'active' : ''} onClick={() => setActiveTab('output')}><Terminal size={14} /> Консоль</button><button className={activeTab === 'diagnostics' ? 'active' : ''} onClick={() => setActiveTab('diagnostics')}><Activity size={14} /> Диагностика</button></div><button className="icon-btn small" aria-label="Очистить консоль" onClick={() => setOutput([])}><Trash2 size={14} /></button></div><div className="output-content" aria-live="polite">{output.length === 0 ? <div className="output-empty"><div className="output-empty-icon"><Terminal size={23} /></div><strong>Ожидание запуска</strong><span>Нажми «Запустить код», чтобы увидеть результат.</span><small>Вывод программы появится здесь.</small></div> : output.map((item, index) => <pre className={`output-line output-${item.type}`} key={`${index}-${item.text}`}>{item.type === 'stdout' ? <span className="output-prefix">›</span> : item.type === 'stderr' ? <span className="output-prefix">×</span> : <span className="output-prefix">✓</span>}{item.text}</pre>)}</div><div className="output-panel-foot"><span className="console-ready-dot" /> Консоль готова <span>·</span> Время выполнения до 2,5 сек.</div></div>
    </div>
    <div className="editor-capabilities"><div><ShieldCheck size={16} /><span>Без отправки кода на сервер</span></div><div><Zap size={16} /><span>Компиляция в WebAssembly</span></div><div><LockKeyhole size={16} /><span>Изолированный iframe</span></div><div><Download size={16} /><span>Автосохранение в локальный профиль</span></div></div>
    <div className="input-limitation"><CircleHelp size={16} /><div><strong>О вводе данных</strong><p>Учебный адаптер принимает Read(x), ReadLn(x), Read(a, b) и ReadLn(a, b) для скалярных переменных. Укажи значения в поле «Входные данные» выше. Для нескольких переменных можно разделять значения пробелами. Ввод в массивы, выражения внутри Read и интерактивный ввод во время выполнения пока не поддерживаются.</p></div></div>
  </div>;
}


function PolytechPage({ state, openEditor }: { state: AppState; openEditor: (code: string) => void }) {
  const [friendCode, setFriendCode] = useState('');
  const [selectedFix, setSelectedFix] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const ownCode = state.progress.draftProgram?.code || starterCode;
  const ownLines = ownCode.split('\n');
  const friendLines = friendCode.split('\n');
  const diffLength = Math.max(ownLines.length, friendLines.length);
  const changedLines = friendCode.trim()
    ? Array.from({ length: diffLength }, (_, index) => ownLines[index] !== friendLines[index]).filter(Boolean).length
    : 0;
  const codeits = calculateCodeits(state);
  const level = Math.floor(codeits / 200) + 1;
  const progressToNext = (codeits % 200) / 2;
  const demoPlayers = [
    { name: 'LoopMaster', avatar: '🔁', points: 1480 },
    { name: 'ArrayFox', avatar: '🦊', points: 1130 },
    { name: 'BeginEnd', avatar: '🧩', points: 860 },
    { name: 'ByteWizard', avatar: '🧙', points: 620 },
  ];
  const ranking = [...demoPlayers, { name: state.profile.name || 'Ты', avatar: state.profile.avatar, points: codeits, current: true }]
    .sort((a, b) => b.points - a.points);
  const currentRank = ranking.findIndex((player) => 'current' in player && player.current) + 1;
  const choices = ['age := 18;', 'age == 18;', 'age : 18;'];
  return <div className="page-stack polytech-page">
    <SectionHeading eyebrow="СООБЩЕСТВО И СОРЕВНОВАНИЯ" title="Политех" description="Набирай Кодиты, тренируйся на мини-челленджах и сравнивай решения с друзьями." right={<div className="polytech-points-badge"><Trophy size={17} /><strong>{codeits}</strong><span>Кодитов</span></div>} />
    <section className="polytech-hero surface-card">
      <div className="polytech-hero-copy"><span className="eyebrow">ТВОЙ ПРОФИЛЬ В ПОЛИТЕХЕ</span><h2>{state.profile.avatar} {state.profile.name || 'Студент'} · уровень {level}</h2><p>За уроки и практику начисляются Кодиты. Сейчас твой результат хранится локально на этом устройстве.</p><div className="polytech-progress"><i style={{ width: progressToNext + '%' }} /></div><small>{codeits % 200} / 200 Кодитов до следующего уровня</small></div>
      <div className="polytech-hero-stats"><div><strong>{state.progress.completedLessons.length}</strong><span>уроков</span></div><div><strong>{state.progress.solvedTasks.length}</strong><span>задач</span></div><div><strong>{state.progress.streak}</strong><span>дней подряд</span></div></div>
    </section>
    <div className="polytech-grid">
      <section className="polytech-card surface-card">
        <div className="polytech-card-heading"><div className="polytech-icon"><Trophy size={18} /></div><div><h2>Рейтинг</h2><p>Твоя позиция в учебном примере</p></div></div>
        <div className="polytech-rank-line"><strong>#{currentRank}</strong><span>твоя позиция среди демо-профилей</span></div>
        <div className="polytech-leaderboard">{ranking.map((player, index) => <div key={player.name} className={'polytech-leader-row ' + ('current' in player && player.current ? 'is-current' : '')}><span className="polytech-rank-number">{index + 1}</span><span className="polytech-avatar">{player.avatar}</span><strong>{player.name}</strong><span className="polytech-score">{player.points} Кодитов</span></div>)}</div>
        <p className="polytech-note">Демо-соперники — вымышленные профили. Общего онлайн-рейтинга пока нет: GitHub Pages не хранит пользовательские аккаунты и очки на сервере.</p>
      </section>
      <section className="polytech-card surface-card">
        <div className="polytech-card-heading"><div className="polytech-icon cyan"><GitCompareArrows size={18} /></div><div><h2>Сравнение кода</h2><p>Посмотри различия в своём и чужом решении</p></div></div>
        <div className="polytech-code-labels"><span>ТВОЙ КОД</span><span>КОД ДРУГА</span></div>
        <div className="polytech-code-panes"><pre aria-label="Твой код">{ownCode}</pre><textarea aria-label="Код друга" value={friendCode} onChange={(event) => setFriendCode(event.target.value)} placeholder="Вставь сюда код друга — сравнение работает прямо в браузере." /></div>
        {friendCode.trim() ? <div className="polytech-diff-summary">{changedLines === 0 ? 'Строки совпадают.' : 'Отличаются строки: ' + changedLines + '.'} Сравнение построчное.</div> : <div className="polytech-diff-summary">Добавь код друга, чтобы увидеть сравнение.</div>}
        {friendCode.trim() && <div className="polytech-diff-list">{Array.from({ length: diffLength }, (_, index) => <div key={index} className={'polytech-diff-row ' + (ownLines[index] === friendLines[index] ? 'same' : 'different')}><span>{index + 1}</span><code>{ownLines[index] || '∅'}</code><code>{friendLines[index] || '∅'}</code></div>)}</div>}
        <button className="btn btn-secondary" onClick={() => openEditor(ownCode)}><Code2 size={15} /> Открыть свой код в редакторе</button>
        <p className="polytech-note">Друзья могут обмениваться кодом вручную. Заявки в друзья и совместное редактирование в реальном времени требуют аккаунтов и сервера; эта версия работает полностью бесплатно и локально.</p>
      </section>
      <section className="polytech-card surface-card polytech-game-card">
        <div className="polytech-card-heading"><div className="polytech-icon orange"><Gamepad2 size={18} /></div><div><h2>Охота на баги</h2><p>Найди ошибку и заработай практический опыт</p></div></div>
        <div className="polytech-bug-code"><span className="bug-line-number">01</span><code>program FixMe;</code><span className="bug-line-number">02</span><code>var age: integer;</code><span className="bug-line-number">03</span><code>begin</code><span className="bug-line-number bug-error">04</span><code className="bug-error">  age = 18;</code><span className="bug-line-number">05</span><code>  Writeln(age);</code><span className="bug-line-number">06</span><code>end.</code></div>
        <strong className="polytech-question">Что нужно исправить в строке 4?</strong>
        <div className="polytech-choices">{choices.map((choice, index) => <button key={choice} className={selectedFix === index ? 'selected' : ''} onClick={() => { setSelectedFix(index); setChecked(false); }}>{choice}</button>)}</div>
        <div className="polytech-game-footer">{checked ? <span className={selectedFix === 0 ? 'correct' : 'incorrect'}>{selectedFix === 0 ? 'Верно! В Pascal для присваивания используется :=' : 'Не совсем. Вспомни оператор присваивания :=.'}</span> : <span>Выбери вариант ответа.</span>}<button className="btn btn-primary" disabled={selectedFix === null} onClick={() => setChecked(true)}>Проверить</button></div>
      </section>
      <section className="polytech-card surface-card">
        <div className="polytech-card-heading"><div className="polytech-icon"><Users size={18} /></div><div><h2>Друзья и команды</h2><p>Совместное обучение — следующий этап</p></div></div>
        <div className="polytech-friends-empty"><Users size={26} /><strong>Обмен кодом уже доступен</strong><span>Вставьте решения друг друга в блок «Сравнение кода».</span></div>
        <p className="polytech-note">Постоянный список друзей, приглашения и общие комнаты пока не активированы: для них нужна серверная синхронизация. Локальные профили не выдаются за реальные аккаунты.</p>
        <a className="btn btn-secondary polytech-feedback-link" href="https://github.com/elalp897-sys/Pascal/issues/new" target="_blank" rel="noreferrer"><MessageSquare size={15} /> Обратная связь на GitHub <ExternalLink size={13} /></a>
      </section>
    </div>
  </div>;
}

function AchievementsPage({ state }: { state: AppState }) {
  const completed = state.progress.completedLessons.length;
  const solved = state.progress.solvedTasks.length;
  const achievements = [
    { id: 'first-lesson', icon: Rocket, title: 'Первый шаг', text: 'Заверши первый урок', progress: Math.min(completed, 1), total: 1, category: 'Обучение' },
    { id: 'five-lessons', icon: BookOpen, title: 'В теме', text: 'Заверши пять уроков', progress: Math.min(completed, 5), total: 5, category: 'Обучение' },
    { id: 'all-basics', icon: GraduationCap, title: 'Основы освоены', text: 'Заверши все уроки первого блока', progress: Math.min(modules[0].lessons.filter((lesson) => state.progress.completedLessons.includes(lesson.id)).length, modules[0].lessons.length), total: modules[0].lessons.length, category: 'Обучение' },
    { id: 'first-task', icon: Code2, title: 'Практик', text: 'Реши свою первую задачу', progress: Math.min(solved, 1), total: 1, category: 'Практика' },
    { id: 'five-tasks', icon: Award, title: 'Пять решений', text: 'Реши пять задач', progress: Math.min(solved, 5), total: 5, category: 'Практика' },
    { id: 'ten-tasks', icon: Trophy, title: 'Упорство', text: 'Реши десять задач', progress: Math.min(solved, 10), total: 10, category: 'Практика' },
    { id: 'all-tasks', icon: TargetIcon, title: 'Решатель', text: 'Реши все задачи раздела', progress: Math.min(solved, practiceTasks.length), total: practiceTasks.length, category: 'Практика' },
    { id: 'streak-three', icon: Flame, title: 'В ритме', text: 'Занимайся три дня подряд', progress: Math.min(state.progress.streak, 3), total: 3, category: 'Привычка' },
    { id: 'first-program', icon: FileCode2, title: 'Создатель', text: 'Сохрани свою программу', progress: Math.min(state.progress.savedPrograms.length, 1), total: 1, category: 'Редактор' },
    { id: 'quiz', icon: ClipboardCheck, title: 'Проверка пройдена', text: 'Заверши мини-тест', progress: Math.min(state.progress.testResults.length, 1), total: 1, category: 'Практика' },
  ];
  const unlocked = achievements.filter((item) => item.progress >= item.total).length;
  return <div className="page-stack"><SectionHeading eyebrow="ТВОИ РЕЗУЛЬТАТЫ" title="Достижения" description="Каждый пройденный урок и решённая задача приближают тебя к следующему уровню." right={<div className="achievement-total"><Trophy size={18} /><strong>{unlocked}/{achievements.length}</strong><span>открыто</span></div>} /><div className="achievement-hero surface-card"><div className="achievement-hero-icon"><Trophy size={28} /></div><div><div className="eyebrow">ТВОЯ КОЛЛЕКЦИЯ</div><h2>Прогресс — это серия маленьких побед</h2><p>Открыто {unlocked} из {achievements.length} достижений. Продолжай учиться, чтобы собрать всю коллекцию.</p></div><div className="achievement-hero-bar"><strong>{Math.round((unlocked / achievements.length) * 100)}%</strong><div className="module-bar"><i style={{ width: `${(unlocked / achievements.length) * 100}%` }} /></div></div></div><div className="achievement-grid">{achievements.map((item) => { const Icon = item.icon; const done = item.progress >= item.total; return <div className={`achievement-card surface-card ${done ? 'unlocked' : ''}`} key={item.id}><div className={`achievement-large-icon ${done ? 'earned' : ''}`}><Icon size={23} /></div><div className="achievement-card-tag">{item.category}</div><h3>{item.title}</h3><p>{item.text}</p><div className="achievement-progress-row"><div className="module-bar"><i style={{ width: `${(item.progress / item.total) * 100}%` }} /></div><span>{item.progress}/{item.total}</span></div><div className="achievement-status">{done ? <><CheckCircle2 size={14} /> Получено</> : <><LockKeyhole size={13} /> В процессе</>}</div></div>; })}</div></div>;
}

function TargetIcon({ size = 20 }: { size?: number }) { return <Activity size={size} />; }

function ProfilePage({ state, updateProfile, onToast }: { state: AppState; updateProfile: (name: string, avatar: string) => void; onToast: (message: string, type?: 'success' | 'error' | 'info') => void }) {
  const [name, setName] = useState(state.profile.name);
  const [avatar, setAvatar] = useState(state.profile.avatar);
  const rewardAvatars = [
    { value: '🧙‍♂️', tasks: 5, title: 'Маг кода' },
    { value: '🦄', tasks: 10, title: 'Единорог' },
    { value: '🐲', tasks: practiceTasks.length, title: 'Мастер Pascal' },
  ];
  const solvedTasks = state.progress.solvedTasks.length;
  useEffect(() => { setName(state.profile.name); setAvatar(state.profile.avatar); }, [state.profile.name, state.profile.avatar]);
  const save = () => { if (!name.trim()) { onToast('Имя не может быть пустым.', 'error'); return; } updateProfile(name.trim(), avatar); onToast('Профиль обновлён.', 'success'); };
  return <div className="page-stack"><SectionHeading eyebrow="ТВОЙ АККАУНТ" title="Профиль" description="Локальный профиль помогает сохранять индивидуальный прогресс на этом устройстве." /><div className="profile-layout"><section className="profile-edit-card surface-card"><div className="profile-edit-head"><div className="profile-avatar profile-big-avatar">{avatar}</div><div><h2>{state.profile.name}</h2><p>Участник Pascal Academy с {formatDate(state.profile.createdAt)}</p><span className="local-profile-badge"><ShieldCheck size={13} /> Локальный профиль</span></div></div><div className="form-field"><label htmlFor="profile-name">Имя</label><input id="profile-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={40} placeholder="Как к тебе обращаться?" /></div><div className="form-field"><label>Аватар</label><div className="avatar-picker">{avatarOptions.map((option) => <button key={option} className={avatar === option ? 'selected' : ''} onClick={() => setAvatar(option)} aria-label={'Выбрать аватар ' + option}>{option}</button>)}{rewardAvatars.map((item) => { const unlocked = solvedTasks >= item.tasks; return <button key={item.value} className={'reward-avatar ' + (avatar === item.value ? 'selected ' : '') + (unlocked ? '' : 'locked')} disabled={!unlocked} onClick={() => setAvatar(item.value)} title={unlocked ? item.title : 'Реши ' + item.tasks + ' задач, чтобы открыть'} aria-label={item.title}>{unlocked ? item.value : <><LockKeyhole size={13} /><small>{item.tasks}</small></>}</button>; })}</div><p className="avatar-reward-note">Особые аватары открываются за решённые задачи: 5, 10 и все задания курса.</p></div><button className="btn btn-primary" onClick={save}><Save size={15} /> Сохранить профиль</button></section><section className="profile-stats-card surface-card"><div className="eyebrow">МОЯ СТАТИСТИКА</div><h2>Путь в Pascal</h2><div className="profile-stat-line"><span>Завершено уроков</span><strong>{state.progress.completedLessons.length} / {allLessons.length}</strong></div><div className="profile-stat-line"><span>Решено задач</span><strong>{state.progress.solvedTasks.length} / {practiceTasks.length}</strong></div><div className="profile-stat-line"><span>Сохранено программ</span><strong>{state.progress.savedPrograms.length}</strong></div><div className="profile-stat-line"><span>Дней подряд</span><strong>{state.progress.streak}</strong></div><div className="profile-progress"><div className="profile-progress-heading"><span>Общий прогресс</span><strong>{progressPercent(state)}%</strong></div><div className="module-bar"><i style={{ width: `${progressPercent(state)}%` }} /></div></div></section></div><div className="privacy-callout"><ShieldCheck size={18} /><div><strong>Твои данные остаются у тебя</strong><p>Профиль не является серверной учётной записью. Данные хранятся в IndexedDB и LocalStorage этого браузера и не синхронизируются между устройствами.</p></div></div></div>;
}

function SettingsPage({ settings, setSettings, state, onExport, onImport, onClear, onToast }: {
  settings: UiSettings; setSettings: (settings: UiSettings) => void; state: AppState; onExport: () => void; onImport: (file: File) => void; onClear: () => void; onToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [compact, setCompact] = useState(settings.compactMode);
  const [autocomplete, setAutocomplete] = useState(() => { try { return localStorage.getItem('pascal-academy-autocomplete') !== 'false'; } catch { return true; } });
  const [syntaxHighlight, setSyntaxHighlight] = useState(() => { try { return localStorage.getItem('pascal-academy-syntax-highlight') !== 'false'; } catch { return true; } });
  const [editorFontSize, setEditorFontSize] = useState(() => { try { return Number(localStorage.getItem('pascal-academy-editor-font-size')) || 14; } catch { return 14; } });
  const toggleAutocomplete = (value: boolean) => { setAutocomplete(value); try { localStorage.setItem('pascal-academy-autocomplete', String(value)); } catch { /* Optional preference. */ } };
  const toggleSyntaxHighlight = (value: boolean) => { setSyntaxHighlight(value); try { localStorage.setItem('pascal-academy-syntax-highlight', String(value)); } catch { /* Optional preference. */ } };
  const setFontSize = (value: number) => { setEditorFontSize(value); try { localStorage.setItem('pascal-academy-editor-font-size', String(value)); } catch { /* Optional preference. */ } };
  const toggleCompact = (value: boolean) => { setCompact(value); setSettings({ ...settings, compactMode: value }); onToast(value ? 'Компактный режим включён.' : 'Компактный режим выключен.', 'success'); };
  return <div className="page-stack"><SectionHeading eyebrow="ПЕРСОНАЛЬНОЕ ПРОСТРАНСТВО" title="Настройки" description="Управляй внешним видом и резервными копиями локальных данных." /><div className="settings-layout"><section className="settings-card surface-card"><div className="settings-card-head"><div className="settings-card-icon"><Sun size={18} /></div><div><h3>Внешний вид</h3><p>Настрой интерфейс под себя.</p></div></div><div className="settings-row"><div><strong>Тема оформления</strong><span>Выбери светлый или тёмный режим.</span></div><div className="theme-choice"><button className={settings.theme === 'dark' ? 'selected' : ''} onClick={() => setSettings({ ...settings, theme: 'dark' })}><Moon size={14} /> Тёмная</button><button className={settings.theme === 'light' ? 'selected' : ''} onClick={() => setSettings({ ...settings, theme: 'light' })}><Sun size={14} /> Светлая</button></div></div><div className="settings-row"><div><strong>Компактный интерфейс</strong><span>Уменьшить вертикальные отступы.</span></div><button className={`switch ${compact ? 'on' : ''}`} role="switch" aria-checked={compact} onClick={() => toggleCompact(!compact)}><i /></button></div></section>
    <section className="settings-card surface-card"><div className="settings-card-head"><div className="settings-card-icon"><Code2 size={18} /></div><div><h3>Редактор кода</h3><p>Настрой подсветку, автодополнение и размер текста.</p></div></div><div className="settings-row"><div><strong>Автодополнение Pascal</strong><span>Показывать продолжения ключевых слов и команд.</span></div><button className={`switch ${autocomplete ? 'on' : ''}`} role="switch" aria-checked={autocomplete} onClick={() => toggleAutocomplete(!autocomplete)}><i /></button></div><div className="settings-row"><div><strong>Подсветка синтаксиса</strong><span>Различать команды, типы, строки и комментарии.</span></div><button className={`switch ${syntaxHighlight ? 'on' : ''}`} role="switch" aria-checked={syntaxHighlight} onClick={() => toggleSyntaxHighlight(!syntaxHighlight)}><i /></button></div><div className="settings-row"><div><strong>Размер шрифта</strong><span>Размер текста в редакторе.</span></div><div className="theme-choice">{[12, 14, 16, 18].map((size) => <button key={size} className={editorFontSize === size ? 'selected' : ''} onClick={() => setFontSize(size)}>{size}</button>)}</div></div></section>
    <section className="settings-card surface-card"><div className="settings-card-head"><div className="settings-card-icon"><Download size={18} /></div><div><h3>Резервная копия</h3><p>Сохрани прогресс и перенеси его на другое устройство.</p></div></div><div className="backup-summary"><div><strong>{state.progress.completedLessons.length + state.progress.solvedTasks.length}</strong><span>событий прогресса</span></div><div><strong>{state.progress.savedPrograms.length}</strong><span>сохранённых программ</span></div><div><strong>{state.progress.testResults.length}</strong><span>результатов тестов</span></div></div><div className="backup-actions"><button className="btn btn-secondary" onClick={onExport}><Download size={15} /> Экспорт JSON</button><button className="btn btn-secondary" onClick={() => fileRef.current?.click()}><Upload size={15} /> Импорт JSON</button><input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) onImport(file); event.currentTarget.value = ''; }} /></div><p className="settings-footnote">Рекомендуем регулярно скачивать резервную копию. Файл содержит имя профиля, прогресс, результаты тестов и сохранённый код.</p></section>
    <section className="settings-card danger-zone"><div className="settings-card-head"><div className="settings-card-icon danger"><Trash2 size={18} /></div><div><h3>Удаление данных</h3><p>Безвозвратно удалить локальные данные Pascal Academy.</p></div></div><div className="settings-row"><div><strong>Сбросить прогресс и профиль</strong><span>Это действие нельзя отменить без резервной копии.</span></div><button className="btn btn-danger" onClick={onClear}><Trash2 size={14} /> Удалить данные</button></div></section></div></div>;
}

export default function App() {
  const initialSettings = useMemo(() => loadUiSettings(), []);
  const [page, setPage] = useState<Page>(() => readPageFromLocation() ?? initialSettings.lastPage);
  const [settings, setSettingsState] = useState<UiSettings>(initialSettings);
  const [state, setState] = useState<AppState>(createDefaultState());
  const stateRef = useRef(state);
  useEffect(() => { stateRef.current = state; }, [state]);
  const [hydrated, setHydrated] = useState(false);
  const [storageFailed, setStorageFailed] = useState(false);
  const [selectedLesson, setSelectedLesson] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'info') => setToast({ message, type }), []);
  const closeToast = useCallback(() => setToast(null), []);

  useEffect(() => {
    let mounted = true;
    loadAppState().then((loaded) => {
      if (!mounted) return;
      setState(updateStreak(loaded));
    }).catch((error) => {
      if (!mounted) return;
      setStorageFailed(true);
      showToast(error instanceof Error ? `${error.message} Прогресс не будет сохранён.` : 'Локальное хранилище недоступно.', 'error');
    }).finally(() => { if (mounted) setHydrated(true); });
    const syncHash = () => setPage(readPageFromLocation() ?? 'dashboard');
    window.addEventListener('hashchange', syncHash);
    return () => { mounted = false; window.removeEventListener('hashchange', syncHash); };
  }, [showToast]);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.dataset.compact = settings.compactMode ? 'true' : 'false';
    saveUiSettings(settings);
  }, [settings]);

  useEffect(() => {
    const earned = unlockedAchievementIds(state);
    const current = state.progress.achievements;
    if (earned.length !== current.length || earned.some((id, index) => id !== current[index])) {
      setState((value) => ({ ...value, progress: { ...value.progress, achievements: earned } }));
    }
  }, [state]);

  useEffect(() => {
    if (!hydrated || storageFailed) return;
    const timeout = window.setTimeout(() => {
      saveAppState(state).catch((error) => {
        setStorageFailed(true);
        showToast(error instanceof Error ? `Не удалось сохранить данные: ${error.message}` : 'Ошибка локального сохранения.', 'error');
      });
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [state, hydrated, storageFailed, showToast]);

  const navigate = useCallback((nextPage: Page) => {
    setPage(nextPage);
    setMenuOpen(false);
    if (nextPage !== 'learn') setSelectedLesson(null);
    const hash = nextPage === 'dashboard' ? '#/' : `#/${nextPage}`;
    if (window.location.hash !== hash) window.location.hash = hash;
    setSettingsState((current) => ({ ...current, lastPage: nextPage }));
  }, []);

  const setSettings = (next: UiSettings) => setSettingsState(next);
  const updateProfile = (name: string, avatar: string) => setState((current) => ({ ...current, profile: { ...current.profile, name, avatar } }));
  const completeLesson = (lessonId: string) => {
    const currentState = stateRef.current;
    const nextState = currentState.progress.completedLessons.includes(lessonId) ? currentState : {
      ...currentState,
      progress: { ...currentState.progress, completedLessons: [...currentState.progress.completedLessons, lessonId] },
    };
    stateRef.current = nextState;
    setState(nextState);
    // Persist milestone actions immediately; the regular autosave is debounced.
    saveAppState(nextState).catch((error) => {
      setStorageFailed(true);
      showToast(error instanceof Error ? `Не удалось сохранить прогресс: ${error.message}` : 'Не удалось сохранить прогресс.', 'error');
    });
    showToast('Урок отмечен как пройденный.', 'success');
  };
  const updatePrograms = (programs: SavedProgram[]) => setState((current) => ({ ...current, progress: { ...current.progress, savedPrograms: programs } }));
  const saveDraft = useCallback((name: string, code: string) => setState((current) => {
    const previous = current.progress.draftProgram;
    if (previous?.name === name && previous.code === code) return current;
    return { ...current, progress: { ...current.progress, draftProgram: { id: 'editor-draft', name: name.trim() || 'Черновик', code: code.slice(0, 50_000), updatedAt: new Date().toISOString() } } };
  }), []);
  const openEditor = (code: string, task?: EditorTaskContext) => { try { sessionStorage.setItem('pascal-academy-editor-code', JSON.stringify({ code })); if (task) sessionStorage.setItem('pascal-academy-active-task', JSON.stringify(task)); else sessionStorage.removeItem('pascal-academy-active-task'); if (task?.input) sessionStorage.setItem('pascal-academy-editor-input', task.input); else sessionStorage.removeItem('pascal-academy-editor-input'); } catch { /* Editor still opens with its default source if session storage is disabled. */ } navigate('editor'); };

  const exportData = () => {
    try {
      const blob = new Blob([buildBackup(state)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `pascal-academy-backup-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      showToast('Резервная копия подготовлена.', 'success');
    } catch { showToast('Не удалось создать резервную копию.', 'error'); }
  };

  const importData = async (file: File) => {
    if (file.size > 5_000_000) { showToast('Файл резервной копии больше 5 МБ.', 'error'); return; }
    try {
      const parsed = parseBackup(await file.text());
      if (!window.confirm('Импорт заменит текущий профиль и прогресс. Продолжить?')) return;
      setState(parsed);
      await saveAppState(parsed);
      setStorageFailed(false);
      showToast('Резервная копия успешно импортирована.', 'success');
    } catch (error) { showToast(error instanceof Error ? error.message : 'Не удалось прочитать файл.', 'error'); }
  };

  const clearData = async () => {
    if (!window.confirm('Удалить профиль, прогресс и сохранённые программы? Это действие нельзя отменить.')) return;
    try {
      await clearAppData();
      const fresh = createDefaultState();
      setState(fresh);
      await saveAppState(fresh);
      setStorageFailed(false);
      showToast('Локальные данные удалены.', 'success');
    } catch (error) { showToast(error instanceof Error ? error.message : 'Не удалось удалить данные.', 'error'); }
  };

  if (!hydrated) return <div className="app-loading"><div className="loading-brand"><div className="brand-mark"><span>P</span><i /></div><div><strong>pascal<span>academy</span></strong><small>ТВОЯ АКАДЕМИЯ КОДА</small></div></div><div className="loading-bar"><i /></div><span>Подготавливаем учебное пространство…</span></div>;

  return <div className="app-shell">
    <Sidebar page={page} navigate={navigate} profile={state.profile} progress={progressPercent(state)} open={menuOpen} onClose={() => setMenuOpen(false)} />
    <div className="main-shell"><Topbar page={page} onMenu={() => setMenuOpen(true)} onTheme={() => setSettingsState((current) => ({ ...current, theme: current.theme === 'dark' ? 'light' : 'dark' }))} theme={settings.theme} profile={state.profile} onProfile={() => navigate('profile')} />
      {storageFailed && <div className="storage-warning"><CircleHelp size={15} /> IndexedDB недоступна: прогресс временно хранится только в памяти этой вкладки. <button onClick={() => setStorageFailed(false)}><X size={14} /></button></div>}
      <main className="main-content" key={page}>
        <AnimatePresence mode="wait"><motion.div key={page} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: .2 }}>
          {page === 'dashboard' && <Dashboard state={state} navigate={navigate} onSelectLesson={setSelectedLesson} onOpenTask={openEditor} />}
          {page === 'learn' && <LearnPage state={state} onComplete={completeLesson} selectedLesson={selectedLesson} setSelectedLesson={setSelectedLesson} navigateEditor={openEditor} />}
          {page === 'practice' && <PracticePage state={state} onQuizComplete={(score, total) => setState((current) => ({ ...current, progress: { ...current.progress, testResults: [...current.progress.testResults, { id: crypto.randomUUID(), score, total, completedAt: new Date().toISOString() }] } }))} openEditor={openEditor} />}
          {page === 'editor' && <CodeEditor state={state} updatePrograms={updatePrograms} onToast={showToast} onDraftSave={saveDraft} onOpenLesson={(lessonId) => { setSelectedLesson(lessonId); navigate('learn'); }} onTaskSolved={async (id) => {
            const currentState = stateRef.current;
            if (currentState.progress.solvedTasks.includes(id)) return;
            const nextState = { ...currentState, progress: { ...currentState.progress, solvedTasks: [...currentState.progress.solvedTasks, id] } };
            stateRef.current = nextState;
            setState(nextState);
            try {
              await saveAppState(nextState);
            } catch (error) {
              setStorageFailed(true);
              showToast(error instanceof Error ? `Не удалось сохранить решение: ${error.message}` : 'Не удалось сохранить решение.', 'error');
            }
          }} />}
          {page === 'achievements' && <AchievementsPage state={state} />}
          {page === 'polytech' && <PolytechPage state={state} openEditor={(code) => openEditor(code)} />}
          {page === 'profile' && <ProfilePage state={state} updateProfile={updateProfile} onToast={showToast} />}
          {page === 'settings' && <SettingsPage settings={settings} setSettings={setSettings} state={state} onExport={exportData} onImport={importData} onClear={clearData} onToast={showToast} />}
        </motion.div></AnimatePresence>
      </main>
      <footer className="app-footer"><span>© 2026 Pascal Academy</span><span>Создано для тех, кто хочет понимать код.</span><span><ShieldCheck size={13} /> Локальные данные</span></footer>
    </div>
    <AnimatePresence>{toast && <Toast message={toast.message} type={toast.type} onClose={closeToast} />}</AnimatePresence>
  </div>;
}
