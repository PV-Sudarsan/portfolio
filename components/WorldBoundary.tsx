'use client';
import { Component, type ReactNode } from 'react';

/** If anything in the 3D film breaks, the visitor gets the flat page instead of a blank one. */
export class WorldBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.warn('The 3D view stopped, showing the flat view instead.', error);
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
