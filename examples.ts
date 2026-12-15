import { Creation } from './components/CreationHistory';

export const DEFAULT_EXAMPLES: Creation[] = [
  {
    id: 'example-1',
    name: 'VibeCode Blog',
    timestamp: new Date(),
    html: `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <script src="https://cdn.tailwindcss.com"></script>
    <title>VibeCode Blog</title>
</head>
<body class="bg-zinc-950 text-zinc-100 font-sans">
    <div class="max-w-4xl mx-auto px-6 py-12">
        <header class="mb-16">
            <h1 class="text-4xl font-bold tracking-tighter mb-2">VibeCode</h1>
            <p class="text-zinc-500">Thoughts on AI, Design, and the Future of Code.</p>
        </header>
        <main class="space-y-12">
            <article class="group cursor-pointer">
                <div class="flex items-center space-x-2 text-xs text-zinc-500 mb-2 uppercase tracking-widest">
                    <span>Feb 22, 2026</span>
                    <span>•</span>
                    <span class="text-blue-400">Engineering</span>
                </div>
                <h2 class="text-2xl font-semibold group-hover:text-blue-400 transition-colors mb-3">The Rise of Generative Artifacts</h2>
                <p class="text-zinc-400 leading-relaxed">How we're moving from static code to dynamic, AI-generated interfaces that adapt to user intent in real-time.</p>
            </article>
            <article class="group cursor-pointer">
                <div class="flex items-center space-x-2 text-xs text-zinc-500 mb-2 uppercase tracking-widest">
                    <span>Feb 15, 2026</span>
                    <span>•</span>
                    <span class="text-emerald-400">Design</span>
                </div>
                <h2 class="text-2xl font-semibold group-hover:text-emerald-400 transition-colors mb-3">Minimalism in the Age of Abundance</h2>
                <p class="text-zinc-400 leading-relaxed">Why less is still more when AI can generate infinite variations of everything.</p>
            </article>
        </main>
    </div>
</body>
</html>`
  },
  {
    id: 'example-2',
    name: 'Retro Cassette',
    timestamp: new Date(),
    html: `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <script src="https://cdn.tailwindcss.com"></script>
    <title>Retro Cassette</title>
    <style>
        @keyframes rotate {
            from { transform: rotate(0deg); }
            to { transform: rotate(360deg); }
        }
        .spinning { animation: rotate 4s linear infinite; }
    </style>
</head>
<body class="bg-zinc-900 flex items-center justify-center min-h-screen">
    <div class="w-80 h-52 bg-zinc-800 rounded-xl border-4 border-zinc-700 shadow-2xl relative overflow-hidden p-4">
        <div class="w-full h-full bg-zinc-800 rounded-lg border-2 border-zinc-600 flex flex-col">
            <div class="h-12 bg-zinc-700/50 border-b border-zinc-600 flex items-center px-4">
                <div class="w-full h-2 bg-zinc-900 rounded-full overflow-hidden">
                    <div class="w-1/3 h-full bg-orange-500"></div>
                </div>
            </div>
            <div class="flex-1 flex items-center justify-around px-8">
                <div class="w-12 h-12 rounded-full border-4 border-zinc-600 flex items-center justify-center spinning">
                    <div class="w-2 h-2 bg-zinc-600"></div>
                </div>
                <div class="w-12 h-12 rounded-full border-4 border-zinc-600 flex items-center justify-center spinning">
                    <div class="w-2 h-2 bg-zinc-600"></div>
                </div>
            </div>
            <div class="h-10 bg-zinc-700/50 border-t border-zinc-600 flex items-center justify-center">
                <span class="text-[10px] font-mono text-zinc-400 tracking-widest">TYPE II • HIGH BIAS</span>
            </div>
        </div>
    </div>
</body>
</html>`
  },
  {
    id: 'example-3',
    name: 'Chess Board',
    timestamp: new Date(),
    html: `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <script src="https://cdn.tailwindcss.com"></script>
    <title>Chess Board</title>
</head>
<body class="bg-zinc-950 flex items-center justify-center min-h-screen">
    <div class="grid grid-cols-8 border-4 border-zinc-800 shadow-2xl">
        ${Array.from({ length: 64 }).map((_, i) => {
            const row = Math.floor(i / 8);
            const col = i % 8;
            const isDark = (row + col) % 2 === 1;
            return `<div class="w-10 h-10 md:w-12 md:h-12 ${isDark ? 'bg-zinc-800' : 'bg-zinc-200'}"></div>`;
        }).join('')}
    </div>
</body>
</html>`
  }
];
