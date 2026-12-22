import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

// jsPDF only dynamically imports html2canvas, canvg, and dompurify inside doc.html() / doc.svg(),
// which this app never uses (all PDFs use pure vector/text drawing). Stubbing these unused
// optional imports eliminates ~360 KB of dead chunks and removes dompurify from the client bundle.
const UNUSED_JSPDF_OPTIONALS = new Set(['html2canvas', 'canvg', 'dompurify']);
function stubUnusedJsPdfOptionals() {
  return {
    name: 'stub-unused-jspdf-optionals',
    enforce: 'pre' as const,
    resolveId(source: string) {
      if (UNUSED_JSPDF_OPTIONALS.has(source)) {
        return `\0virtual:unused-jspdf-${source}`;
      }
      return null;
    },
    load(id: string) {
      if (id.startsWith('\0virtual:unused-jspdf-')) {
        return 'export default {};';
      }
      return null;
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [
      stubUnusedJsPdfOptionals(),
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['icon.svg', 'apple-touch-icon.png'],
        manifest: {
          id: '/',
          name: 'Educational Architect',
          short_name: 'EduArchitect',
          description: 'Piattaforma scolastica per verifiche, quiz e workbook con valutazione formativa e tenuta offline.',
          theme_color: '#0C0F14',
          background_color: '#0C0F14',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,woff,woff2}'],
          // Exclude teacher-only lazy chunks & PDF/ZIP libraries (~1.2 MB total) from SW precache
          // so student devices on school Wi-Fi only download the lean student/offline exam runtime.
          globIgnores: [
            '**/jspdf*.js',
            '**/jszip*.js',
            '**/*unused-jspdf*.js',
            '**/TeacherDashboard-*.js',
            '**/ClassroomLiveMonitor-*.js',
            '**/GoogleFormsImportModal-*.js',
            '**/ZeroPiiRosterModal-*.js',
            '**/SubmissionDetailModal-*.js',
            '**/ExamItemAnalysisPanel-*.js',
            '**/AiExamGeneratorModal-*.js',
            '**/ExamPreviewModal-*.js',
            '**/ElectronicRegisterExportModal-*.js',
            '**/ExamLibraryPanel-*.js',
            '**/PrintableLedgerModal-*.js',
            '**/TeacherArchiveModal-*.js',
            '**/TeacherAccessHelpModal-*.js',
            '**/pdfExport-*.js',
            '**/examAnalytics-*.js',
          ],
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          navigateFallbackDenylist: [/^\/api\//, /^\/node_modules\//, /^\/@/, /^\/src\//, /^\/server(\/|\.)/i, /\.(cjs|map)$/i],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
    ],
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    optimizeDeps: {
      // Wait for initial crawl before finalizing chunks to keep a single consistent dep hash.
      holdUntilCrawlEnd: true,
      // Pre-bundle deps used exclusively inside lazy TeacherDashboard/StudentView
      // so dynamic import() never triggers mid-session Vite re-optimization (504).
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
        'lucide-react',
        'jspdf',
        'jszip',
      ],
    },
    build: {
      rollupOptions: {
        output: {
          // Split vendor libraries into stable chunks: parallel downloads and
          // browser cache that survives between releases.
          manualChunks(id: string) {
            if (!id.includes('node_modules')) return undefined;
            if (
              id.includes('/node_modules/react/') ||
              id.includes('/node_modules/react-dom/') ||
              id.includes('/node_modules/scheduler/')
            ) {
              return 'vendor-react';
            }
            if (id.includes('@firebase/firestore') || id.includes('/firebase/firestore')) {
              return 'vendor-firestore';
            }
            if (id.includes('firebase') || id.includes('@firebase')) {
              return 'vendor-firebase-auth';
            }
            if (id.includes('lucide-react')) return 'vendor-icons';
            return undefined;
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
