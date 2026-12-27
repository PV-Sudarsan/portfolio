import { createRoot } from 'react-dom/client';
import Page from '@/app/page';
import { film } from '@/lib/film';
import { scroll, useStore } from '@/lib/store';

// The whole page, without Next. tools/page.mjs drives it.
Object.assign(window, { __store: useStore, __scroll: scroll, __film: film });
createRoot(document.getElementById('root')!).render(<Page />);
