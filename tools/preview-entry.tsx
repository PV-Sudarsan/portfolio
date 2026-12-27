import { createRoot } from 'react-dom/client';
import Experience from '@/components/world/Experience';
import { useStore } from '@/lib/store';
import { lens } from '@/components/world/Effects';
import { U } from '@/lib/world';

// The film on its own, without the page. tools/preview.mjs drives it.
const w = window as unknown as { __mode?: 'full' | 'lite'; __store?: unknown };
useStore.getState().setMode(w.__mode ?? 'full');
useStore.getState().enter();
w.__store = useStore;
// for --cam: tries other cameras without a rebuild
Object.assign(window, { __lens: lens, __U: U });
createRoot(document.getElementById('root')!).render(<Experience />);
