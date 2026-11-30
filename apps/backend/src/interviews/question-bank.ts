/**
 * Curated, offline interview question bank. Each question lists the key points a strong answer
 * covers; the mock-interview scorer checks answers against them (with synonyms), so feedback is
 * explainable and works without any AI model.
 */
export type BankType = 'TECHNICAL' | 'CODING' | 'SCENARIO' | 'PROJECT' | 'HR';
export type BankDifficulty = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';

export interface KeyPoint {
  /** What the point is, shown in feedback */
  label: string;
  /** Any of these (case-insensitive, word-boundary) counts as covering the point */
  terms: string[];
}

export interface BankQuestion {
  id: string;
  topic: string;
  type: BankType;
  difficulty: BankDifficulty;
  question: string;
  keyPoints: KeyPoint[];
  /** Short model answer outline */
  answer: string;
}

const kp = (label: string, ...terms: string[]): KeyPoint => ({ label, terms: terms.length ? terms : [label] });

export const TOPICS: { key: string; label: string; aliases: string[] }[] = [
  { key: 'angular', label: 'Angular', aliases: ['angular', 'angularjs'] },
  { key: 'typescript', label: 'TypeScript', aliases: ['typescript', 'ts'] },
  { key: 'javascript', label: 'JavaScript', aliases: ['javascript', 'js', 'es6', 'ecmascript'] },
  { key: 'rxjs', label: 'RxJS', aliases: ['rxjs', 'observables', 'reactive programming'] },
  { key: 'ngrx', label: 'NgRx / state management', aliases: ['ngrx', 'redux', 'state management', 'signals'] },
  { key: 'html-css', label: 'HTML & CSS', aliases: ['html', 'css', 'scss', 'sass', 'tailwind', 'html5', 'css3'] },
  { key: 'testing', label: 'Testing', aliases: ['jasmine', 'karma', 'jest', 'vitest', 'unit testing', 'cypress', 'playwright', 'testing'] },
  { key: 'web-performance', label: 'Web performance & security', aliases: ['performance', 'web performance', 'security', 'owasp', 'accessibility'] },
  { key: 'node', label: 'Node.js & APIs', aliases: ['node', 'node.js', 'nodejs', 'express', 'nestjs', 'rest', 'rest api'] },
  { key: 'system-design', label: 'Frontend system design', aliases: ['system design', 'architecture', 'micro frontends', 'microfrontends'] },
  { key: 'hr', label: 'HR & behavioural', aliases: ['hr', 'behavioural', 'behavioral'] },
];

export const QUESTION_BANK: BankQuestion[] = [
  // ---------------- Angular ----------------
  {
    id: 'ng-1',
    topic: 'angular',
    type: 'TECHNICAL',
    difficulty: 'BEGINNER',
    question: 'What are the main building blocks of an Angular application?',
    keyPoints: [kp('Components', 'component'), kp('Templates & data binding', 'template', 'binding'), kp('Services & dependency injection', 'service', 'dependency injection', 'di', 'inject'), kp('Routing', 'router', 'routing', 'route'), kp('Directives & pipes', 'directive', 'pipe')],
    answer: 'Components (class + template + styles) render the UI; templates use data binding; services hold shared logic and are provided through dependency injection; the router maps URLs to components; directives and pipes extend templates. Modern Angular uses standalone components instead of NgModules.',
  },
  {
    id: 'ng-2',
    topic: 'angular',
    type: 'TECHNICAL',
    difficulty: 'INTERMEDIATE',
    question: 'How does change detection work in Angular, and how do OnPush and signals change it?',
    keyPoints: [kp('Zone.js triggers checks after async events', 'zone', 'zone.js', 'async'), kp('Component tree is checked top-down', 'tree', 'top-down', 'top down'), kp('OnPush checks only on input reference change / events / markForCheck', 'onpush', 'markforcheck', 'immutable', 'reference'), kp('Signals give fine-grained reactivity / zoneless', 'signal', 'zoneless', 'computed', 'effect')],
    answer: 'By default zone.js patches async APIs and Angular checks the component tree top-down after each event. OnPush skips a subtree unless an input reference changes, an event fires inside it, an async pipe emits, or markForCheck is called. Signals notify exactly the views that read them, enabling zoneless apps.',
  },
  {
    id: 'ng-3',
    topic: 'angular',
    type: 'TECHNICAL',
    difficulty: 'INTERMEDIATE',
    question: 'Explain Angular dependency injection and provider scopes.',
    keyPoints: [kp('Injector hierarchy', 'hierarchy', 'hierarchical', 'injector'), kp('providedIn root singleton', 'providedin', 'root', 'singleton'), kp('Component-level providers create new instances', 'component level', 'providers array', 'new instance'), kp('inject() function or constructor injection', 'inject(', 'inject function', 'constructor'), kp('Injection tokens', 'injectiontoken', 'token')],
    answer: 'Angular resolves dependencies through a hierarchy of injectors (environment/root → component). providedIn: "root" gives an app-wide singleton; providers on a component create an instance per component subtree. Use inject() or constructor parameters; InjectionToken for non-class values.',
  },
  {
    id: 'ng-4',
    topic: 'angular',
    type: 'SCENARIO',
    difficulty: 'ADVANCED',
    question: 'A large Angular page is slow when a list of 5,000 rows updates. How would you fix it?',
    keyPoints: [kp('trackBy / track expression', 'trackby', 'track'), kp('OnPush / signals', 'onpush', 'signal'), kp('Virtual scrolling', 'virtual scroll', 'cdk', 'virtualization', 'windowing'), kp('Pagination or lazy loading', 'pagination', 'paginate', 'lazy'), kp('Profile first', 'profile', 'profiler', 'devtools', 'measure')],
    answer: 'Measure with Angular DevTools first. Use track in @for so rows are reused, OnPush/signals to limit checks, CDK virtual scrolling to render only visible rows, and paginate or lazy-load data. Avoid heavy template function calls; use pure pipes or computed signals.',
  },
  {
    id: 'ng-5',
    topic: 'angular',
    type: 'TECHNICAL',
    difficulty: 'INTERMEDIATE',
    question: 'How do route guards and lazy loading work in the Angular router?',
    keyPoints: [kp('canActivate / canMatch guards', 'canactivate', 'canmatch', 'guard'), kp('Functional guards return boolean/UrlTree', 'urltree', 'boolean', 'redirect'), kp('loadComponent / loadChildren', 'loadcomponent', 'loadchildren', 'lazy'), kp('Smaller initial bundle', 'bundle', 'chunk', 'initial load')],
    answer: 'Guards (canActivate, canMatch, canDeactivate) are functions returning boolean or a UrlTree to redirect. loadComponent/loadChildren split routes into separate chunks loaded on demand, reducing the initial bundle.',
  },
  {
    id: 'ng-6',
    topic: 'angular',
    type: 'TECHNICAL',
    difficulty: 'BEGINNER',
    question: 'What is the difference between template-driven and reactive forms?',
    keyPoints: [kp('Reactive forms are defined in the class', 'formgroup', 'formcontrol', 'class', 'typescript'), kp('Template-driven use ngModel', 'ngmodel', 'template'), kp('Validation approach', 'validator', 'validation'), kp('Testability / scalability', 'test', 'scalable', 'complex')],
    answer: 'Template-driven forms build the model from ngModel directives in the template - quick for simple forms. Reactive forms define FormGroup/FormControl in the component, are synchronous, strongly typed, easier to test and better for complex dynamic validation.',
  },
  // ---------------- TypeScript ----------------
  {
    id: 'ts-1',
    topic: 'typescript',
    type: 'TECHNICAL',
    difficulty: 'BEGINNER',
    question: 'What is the difference between an interface and a type alias in TypeScript?',
    keyPoints: [kp('Both describe shapes', 'shape', 'object'), kp('Interfaces can be merged / extended', 'merge', 'declaration merging', 'extends'), kp('Types support unions / intersections / mapped types', 'union', 'intersection', 'mapped')],
    answer: 'Both describe object shapes. Interfaces support declaration merging and extends; type aliases can express unions, intersections, tuples, mapped and conditional types. Use interfaces for public object contracts and types for compositions.',
  },
  {
    id: 'ts-2',
    topic: 'typescript',
    type: 'TECHNICAL',
    difficulty: 'INTERMEDIATE',
    question: 'Explain generics with an example.',
    keyPoints: [kp('Type parameters', 'type parameter', '<t>', 'generic'), kp('Reusable and type-safe', 'reusable', 'type safe', 'type-safe'), kp('Constraints with extends', 'extends', 'constraint'), kp('Example', 'example', 'function', 'array')],
    answer: 'Generics let a function or type work with many types while keeping type safety, e.g. function first<T>(items: T[]): T | undefined. Constraints (T extends { id: string }) limit what T may be.',
  },
  {
    id: 'ts-3',
    topic: 'typescript',
    type: 'TECHNICAL',
    difficulty: 'ADVANCED',
    question: 'What are conditional and mapped types? When have you used utility types?',
    keyPoints: [kp('Conditional types', 'conditional', 'extends ?', 'infer'), kp('Mapped types', 'mapped', 'keyof', 'in keyof'), kp('Utility types', 'partial', 'pick', 'omit', 'record', 'readonly', 'required')],
    answer: 'Conditional types choose a type based on a condition (T extends U ? X : Y, with infer). Mapped types transform each property ([K in keyof T]). Utility types like Partial, Pick, Omit, Record and Readonly are built from them - e.g. Partial<User> for patch DTOs.',
  },
  {
    id: 'ts-4',
    topic: 'typescript',
    type: 'TECHNICAL',
    difficulty: 'INTERMEDIATE',
    question: 'What is the difference between unknown, any and never?',
    keyPoints: [kp('any disables checking', 'any', 'disables', 'unsafe'), kp('unknown must be narrowed', 'unknown', 'narrow', 'type guard'), kp('never is the empty type / exhaustiveness', 'never', 'exhaustive', 'unreachable')],
    answer: 'any switches off type checking. unknown accepts any value but must be narrowed before use, so it is the safe choice for external data. never has no values - used for exhaustiveness checks and functions that never return.',
  },
  // ---------------- JavaScript ----------------
  {
    id: 'js-1',
    topic: 'javascript',
    type: 'TECHNICAL',
    difficulty: 'BEGINNER',
    question: 'Explain closures in JavaScript.',
    keyPoints: [kp('Function remembers its lexical scope', 'lexical', 'scope', 'remember'), kp('Inner function accesses outer variables', 'inner', 'outer'), kp('Use cases: data privacy, factories, callbacks', 'private', 'privacy', 'factory', 'callback', 'counter')],
    answer: 'A closure is a function bundled with the lexical scope it was created in, so an inner function keeps access to outer variables after the outer function returns - used for private state, factories and callbacks.',
  },
  {
    id: 'js-2',
    topic: 'javascript',
    type: 'TECHNICAL',
    difficulty: 'INTERMEDIATE',
    question: 'How does the event loop work? What is the difference between microtasks and macrotasks?',
    keyPoints: [kp('Single-threaded call stack', 'call stack', 'single thread', 'single-threaded'), kp('Task (macrotask) queue', 'macrotask', 'task queue', 'settimeout'), kp('Microtasks run first', 'microtask', 'promise', 'then'), kp('Rendering between tasks', 'render', 'paint')],
    answer: 'JS runs on one call stack. When it empties, the event loop runs all queued microtasks (promise callbacks, queueMicrotask), then may render, then takes the next macrotask (setTimeout, I/O, events).',
  },
  {
    id: 'js-3',
    topic: 'javascript',
    type: 'CODING',
    difficulty: 'INTERMEDIATE',
    question: 'Implement a debounce function and explain where you would use it.',
    keyPoints: [kp('Clears previous timer', 'cleartimeout', 'clear'), kp('Sets a new timer', 'settimeout', 'timer'), kp('Calls with latest arguments', 'arguments', 'args', 'apply'), kp('Use case: search input / resize', 'search', 'input', 'resize', 'scroll')],
    answer: 'function debounce(fn, ms) { let t; return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); }; } - used for search-as-you-type, resize and autosave to avoid firing on every event.',
  },
  {
    id: 'js-4',
    topic: 'javascript',
    type: 'TECHNICAL',
    difficulty: 'BEGINNER',
    question: 'What is the difference between var, let and const?',
    keyPoints: [kp('var is function-scoped', 'function scope', 'function-scoped'), kp('let/const are block-scoped', 'block'), kp('Hoisting and temporal dead zone', 'hoist', 'temporal dead zone', 'tdz'), kp('const cannot be reassigned', 'reassign', 'constant')],
    answer: 'var is function-scoped and hoisted (initialised as undefined). let and const are block-scoped and in a temporal dead zone until declared. const prevents reassignment but not mutation of objects.',
  },
  // ---------------- RxJS ----------------
  {
    id: 'rx-1',
    topic: 'rxjs',
    type: 'TECHNICAL',
    difficulty: 'INTERMEDIATE',
    question: 'Compare switchMap, mergeMap, concatMap and exhaustMap.',
    keyPoints: [kp('switchMap cancels previous', 'switchmap', 'cancel'), kp('mergeMap runs in parallel', 'mergemap', 'parallel', 'concurrent'), kp('concatMap queues in order', 'concatmap', 'order', 'sequence', 'queue'), kp('exhaustMap ignores while busy', 'exhaustmap', 'ignore')],
    answer: 'switchMap unsubscribes from the previous inner observable (typeahead search). mergeMap runs all concurrently. concatMap queues and preserves order (sequential saves). exhaustMap ignores new values while one is running (login button).',
  },
  {
    id: 'rx-2',
    topic: 'rxjs',
    type: 'TECHNICAL',
    difficulty: 'BEGINNER',
    question: 'What is the difference between a Subject, BehaviorSubject and ReplaySubject?',
    keyPoints: [kp('Subject is multicast with no initial value', 'subject', 'multicast'), kp('BehaviorSubject holds current value', 'behaviorsubject', 'current value', 'initial value'), kp('ReplaySubject replays N values', 'replaysubject', 'replay', 'buffer')],
    answer: 'A Subject multicasts to subscribers but new subscribers miss earlier values. BehaviorSubject requires an initial value and gives new subscribers the latest value. ReplaySubject replays a buffer of past values.',
  },
  {
    id: 'rx-3',
    topic: 'rxjs',
    type: 'SCENARIO',
    difficulty: 'INTERMEDIATE',
    question: 'How do you avoid memory leaks from subscriptions in Angular?',
    keyPoints: [kp('async pipe', 'async pipe', 'async'), kp('takeUntilDestroyed / takeUntil', 'takeuntildestroyed', 'takeuntil', 'destroyref'), kp('Unsubscribe on destroy', 'unsubscribe', 'ngondestroy'), kp('toSignal', 'tosignal', 'signal')],
    answer: 'Prefer the async pipe or toSignal so Angular manages subscriptions. Otherwise use takeUntilDestroyed(DestroyRef) or unsubscribe in ngOnDestroy. HTTP observables complete on their own.',
  },
  // ---------------- NgRx ----------------
  {
    id: 'ngrx-1',
    topic: 'ngrx',
    type: 'TECHNICAL',
    difficulty: 'INTERMEDIATE',
    question: 'Explain the NgRx data flow: actions, reducers, selectors and effects.',
    keyPoints: [kp('Actions describe events', 'action', 'dispatch'), kp('Reducers are pure functions producing new state', 'reducer', 'pure', 'immutable'), kp('Selectors derive memoised state', 'selector', 'memoize', 'memoise'), kp('Effects handle side effects', 'effect', 'side effect', 'api')],
    answer: 'Components dispatch actions; reducers are pure functions that return new immutable state; selectors read and memoise derived state; effects listen to actions to perform side effects such as API calls and dispatch result actions.',
  },
  {
    id: 'ngrx-2',
    topic: 'ngrx',
    type: 'SCENARIO',
    difficulty: 'ADVANCED',
    question: 'When would you NOT use NgRx? What alternatives exist?',
    keyPoints: [kp('Small or local state', 'small', 'local state', 'simple'), kp('Boilerplate / complexity cost', 'boilerplate', 'complexity', 'overhead'), kp('Services with signals', 'signal', 'service'), kp('Component store / signal store', 'component store', 'signal store', 'signalstore')],
    answer: 'For small apps or state local to a feature, NgRx adds boilerplate. A service with signals, NgRx SignalStore or ComponentStore is often enough; reach for the global store when many features share complex state and you need devtools and strict flows.',
  },
  // ---------------- HTML/CSS ----------------
  {
    id: 'css-1',
    topic: 'html-css',
    type: 'TECHNICAL',
    difficulty: 'BEGINNER',
    question: 'Explain the CSS box model and box-sizing.',
    keyPoints: [kp('Content, padding, border, margin', 'padding', 'border', 'margin', 'content'), kp('content-box vs border-box', 'border-box', 'content-box', 'box-sizing')],
    answer: 'Each element is content + padding + border + margin. With box-sizing: content-box the width excludes padding/border; border-box includes them, which makes layouts predictable.',
  },
  {
    id: 'css-2',
    topic: 'html-css',
    type: 'TECHNICAL',
    difficulty: 'INTERMEDIATE',
    question: 'When do you use Flexbox versus CSS Grid?',
    keyPoints: [kp('Flexbox is one-dimensional', 'one-dimensional', 'one dimension', 'row or column', 'flex'), kp('Grid is two-dimensional', 'two-dimensional', 'two dimension', 'rows and columns', 'grid'), kp('Examples', 'navbar', 'layout', 'card', 'example')],
    answer: 'Flexbox lays out items along one axis - toolbars, nav bars, aligning items. Grid handles rows and columns together - page layouts and card grids. They combine well.',
  },
  {
    id: 'css-3',
    topic: 'html-css',
    type: 'TECHNICAL',
    difficulty: 'INTERMEDIATE',
    question: 'How do you make a web page accessible?',
    keyPoints: [kp('Semantic HTML', 'semantic', 'landmark', 'heading'), kp('Keyboard navigation & focus', 'keyboard', 'focus', 'tab'), kp('ARIA where needed', 'aria', 'label'), kp('Colour contrast', 'contrast', 'colour', 'color'), kp('Alt text', 'alt', 'screen reader')],
    answer: 'Use semantic elements and headings, label every control, make everything keyboard reachable with visible focus, add ARIA only where semantics are missing, ensure WCAG contrast and provide alt text; test with a screen reader.',
  },
  // ---------------- Testing ----------------
  {
    id: 'test-1',
    topic: 'testing',
    type: 'TECHNICAL',
    difficulty: 'INTERMEDIATE',
    question: 'How do you unit test an Angular component that depends on an HTTP service?',
    keyPoints: [kp('TestBed configuration', 'testbed', 'configuretestingmodule'), kp('Mock or stub the service', 'mock', 'stub', 'spy', 'fake'), kp('HttpTestingController', 'httptestingcontroller', 'provideHttpClientTesting'), kp('Assert on rendered DOM', 'dom', 'fixture', 'detectchanges')],
    answer: 'Configure TestBed with the component, provide a mocked service (or HttpClient testing utilities with HttpTestingController), trigger change detection with the fixture and assert on the rendered DOM and calls.',
  },
  {
    id: 'test-2',
    topic: 'testing',
    type: 'TECHNICAL',
    difficulty: 'BEGINNER',
    question: 'What is the difference between unit, integration and end-to-end tests?',
    keyPoints: [kp('Unit tests isolate one unit', 'unit', 'isolation', 'isolate'), kp('Integration tests check parts together', 'integration', 'together'), kp('E2E tests the whole app like a user', 'end-to-end', 'e2e', 'browser', 'user'), kp('Test pyramid', 'pyramid', 'fast', 'slow')],
    answer: 'Unit tests check one function/component in isolation and are fast; integration tests check several parts together (e.g. API + DB); end-to-end tests drive the real app in a browser. Keep many unit tests and fewer E2E tests (test pyramid).',
  },
  // ---------------- Web performance & security ----------------
  {
    id: 'perf-1',
    topic: 'web-performance',
    type: 'TECHNICAL',
    difficulty: 'INTERMEDIATE',
    question: 'How would you improve the load time of a single-page application?',
    keyPoints: [kp('Code splitting / lazy loading', 'lazy', 'code splitting', 'chunk'), kp('Reduce bundle size', 'bundle', 'tree shaking', 'tree-shaking'), kp('Caching / CDN', 'cache', 'cdn'), kp('Image optimisation', 'image', 'webp', 'lazy-load'), kp('Measure with Lighthouse / Core Web Vitals', 'lighthouse', 'web vitals', 'lcp', 'measure')],
    answer: 'Measure with Lighthouse and Core Web Vitals, then lazy-load routes, shrink bundles (tree shaking, remove heavy libraries), cache assets with a CDN and long-lived hashes, optimise images and defer non-critical scripts.',
  },
  {
    id: 'sec-1',
    topic: 'web-performance',
    type: 'TECHNICAL',
    difficulty: 'INTERMEDIATE',
    question: 'How do you protect a web app against XSS and CSRF?',
    keyPoints: [kp('Escape / sanitise output', 'escape', 'sanitize', 'sanitise', 'innerhtml'), kp('Content Security Policy', 'csp', 'content security policy'), kp('CSRF tokens / SameSite cookies', 'csrf token', 'samesite', 'double submit', 'token'), kp('httpOnly cookies', 'httponly')],
    answer: 'Angular escapes bindings by default; avoid bypassSecurityTrust and raw innerHTML, add a Content Security Policy. For CSRF use SameSite cookies plus a CSRF token (double-submit) on state-changing requests; keep auth cookies httpOnly.',
  },
  // ---------------- Node ----------------
  {
    id: 'node-1',
    topic: 'node',
    type: 'TECHNICAL',
    difficulty: 'INTERMEDIATE',
    question: 'How do you design a good REST API?',
    keyPoints: [kp('Resource-based URLs and HTTP verbs', 'resource', 'get', 'post', 'put', 'patch', 'delete', 'verb'), kp('Correct status codes', 'status code', '404', '201', '400'), kp('Validation', 'validation', 'validate'), kp('Pagination / filtering', 'pagination', 'filter'), kp('Versioning / documentation', 'version', 'openapi', 'swagger', 'documentation')],
    answer: 'Model resources with nouns and use HTTP verbs, return precise status codes, validate input, paginate and filter collections, document with OpenAPI and version breaking changes.',
  },
  {
    id: 'node-2',
    topic: 'node',
    type: 'TECHNICAL',
    difficulty: 'ADVANCED',
    question: 'How does Node.js handle concurrency, and how do you deal with CPU-heavy work?',
    keyPoints: [kp('Event loop with non-blocking I/O', 'event loop', 'non-blocking', 'async'), kp('libuv thread pool', 'libuv', 'thread pool'), kp('Worker threads / child processes for CPU work', 'worker thread', 'worker_threads', 'child process', 'fork'), kp('Queue / offload', 'queue', 'offload', 'background')],
    answer: 'Node runs JS on one event loop and delegates I/O to the OS/libuv thread pool, so it handles many concurrent connections. CPU-heavy work blocks the loop, so move it to worker threads, child processes or a background job queue.',
  },
  // ---------------- System design ----------------
  {
    id: 'sd-1',
    topic: 'system-design',
    type: 'SCENARIO',
    difficulty: 'ADVANCED',
    question: 'Design the frontend architecture for a large dashboard used by several teams.',
    keyPoints: [kp('Feature-based structure / boundaries', 'feature', 'module', 'boundary', 'domain'), kp('Shared design system / component library', 'design system', 'component library', 'shared'), kp('State management strategy', 'state', 'store', 'signal'), kp('Lazy loading & performance', 'lazy', 'performance'), kp('Testing & CI', 'test', 'ci', 'pipeline'), kp('Micro frontends trade-offs', 'micro frontend', 'microfrontend', 'module federation')],
    answer: 'Split by feature/domain with clear ownership, share a design system, keep state local by default with a store for cross-feature data, lazy-load features, enforce boundaries with lint rules and CI tests. Consider micro frontends only when teams need independent deployments.',
  },
  {
    id: 'sd-2',
    topic: 'system-design',
    type: 'SCENARIO',
    difficulty: 'INTERMEDIATE',
    question: 'How would you build a real-time notifications feature?',
    keyPoints: [kp('WebSockets / SSE / polling', 'websocket', 'sse', 'server-sent', 'polling'), kp('Reconnection & backoff', 'reconnect', 'backoff', 'retry'), kp('Read/unread state persisted', 'unread', 'persist', 'database'), kp('Scaling (pub/sub)', 'pub/sub', 'pubsub', 'redis', 'scale')],
    answer: 'Push events over WebSockets or Server-Sent Events (fall back to polling), reconnect with backoff, persist notifications and read state server-side, and fan out through pub/sub when running several servers.',
  },
  // ---------------- HR ----------------
  {
    id: 'hr-1',
    topic: 'hr',
    type: 'HR',
    difficulty: 'BEGINNER',
    question: 'Tell me about yourself.',
    keyPoints: [kp('Current role and experience', 'currently', 'years', 'experience', 'role'), kp('Key skills', 'skill', 'angular', 'typescript', 'expertise'), kp('A concrete achievement', 'built', 'led', 'delivered', 'improved', 'achievement'), kp('Why this role', 'looking for', 'interested', 'next', 'this role', 'opportunity')],
    answer: 'Two minutes: present (current role, years, main skills) → one or two concrete achievements → why you are looking for this role now. Keep it relevant to the job.',
  },
  {
    id: 'hr-2',
    topic: 'hr',
    type: 'HR',
    difficulty: 'INTERMEDIATE',
    question: 'Describe a challenging situation at work and how you handled it.',
    keyPoints: [kp('Situation', 'situation', 'when', 'project'), kp('Task / your responsibility', 'task', 'responsible', 'my role'), kp('Action you took', 'action', 'i decided', 'i did', 'i worked', 'i proposed'), kp('Result, ideally measurable', 'result', 'outcome', '%', 'reduced', 'improved', 'delivered')],
    answer: 'Use STAR: Situation (context), Task (your responsibility), Action (what you specifically did), Result (measurable outcome and what you learned).',
  },
  {
    id: 'hr-3',
    topic: 'hr',
    type: 'HR',
    difficulty: 'BEGINNER',
    question: 'Why do you want to leave your current job?',
    keyPoints: [kp('Positive framing', 'growth', 'learn', 'opportunity', 'challenge'), kp('No negativity about employer', 'grateful', 'learned a lot', 'appreciate'), kp('Link to this role', 'this role', 'your company', 'here')],
    answer: 'Stay positive: what you learned, what growth you are looking for, and why this role offers it. Never criticise your current employer.',
  },
  {
    id: 'hr-4',
    topic: 'hr',
    type: 'HR',
    difficulty: 'INTERMEDIATE',
    question: 'What are your salary expectations?',
    keyPoints: [kp('Researched market range', 'market', 'research', 'range'), kp('A range rather than one number', 'range', 'between', 'lpa'), kp('Open to total compensation', 'total', 'compensation', 'benefits', 'flexible')],
    answer: 'Give a researched range anchored on market data for the role and your experience, mention you consider the total package, and stay open to discussion.',
  },
  {
    id: 'hr-5',
    topic: 'hr',
    type: 'PROJECT',
    difficulty: 'INTERMEDIATE',
    question: 'Walk me through the most significant project you have worked on.',
    keyPoints: [kp('Problem and context', 'problem', 'goal', 'business'), kp('Your role and decisions', 'my role', 'i designed', 'i built', 'i led', 'decision'), kp('Technologies and why', 'angular', 'because', 'chose', 'stack', 'technology'), kp('Outcome and learning', 'result', 'impact', 'learned', 'users')],
    answer: 'Explain the problem and who it served, your specific role and key decisions (with reasons), the technology choices, the measurable impact and what you would do differently.',
  },
];

export function topicFor(skill: string): string | null {
  const s = skill.toLowerCase().trim();
  return TOPICS.find((t) => t.key === s || t.aliases.includes(s))?.key ?? null;
}

/** Topics relevant to a job's skills (HR always included). */
export function topicsForSkills(skills: string[]): string[] {
  const set = new Set<string>();
  for (const s of skills) {
    const t = topicFor(s);
    if (t) set.add(t);
  }
  set.add('hr');
  return TOPICS.map((t) => t.key).filter((k) => set.has(k));
}
