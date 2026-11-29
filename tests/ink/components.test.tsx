/** React smoke tests in jsdom (no canvas backend, no layout): mount, wiring, no crashes. */
import { beforeAll, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { InkDocumentView, InkToolbar, PencilCalibration, type InkDocumentHandle } from '@/ink';
import { NotebookLibrary, NotebookView, notebookRepository } from '@/notebook';
import { getToolSettings } from '@/ink/store/toolSettings';

beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
});

describe('ink components', () => {
  it('InkDocumentView mounts pages with content + canvases and exposes a handle', async () => {
    const ref = createRef<InkDocumentHandle>();
    render(
      <>
        <InkToolbar target={ref} />
        <InkDocumentView
          ref={ref}
          documentId="lesson-x"
          pages={[
            { inkPageId: 'lesson:x:p1', width: 768, height: 900, templateVersion: 1, contentRevision: 1, paper: 'none', renderContent: () => <p>Hei maailma</p> },
            { inkPageId: 'lesson:x:p2', width: 768, height: 900, templateVersion: 1, paper: 'none' },
          ]}
        />
      </>,
    );
    expect(screen.getByText('Hei maailma')).toBeTruthy();
    expect(document.querySelectorAll('[data-ink-page-id]')).toHaveLength(2);
    expect(document.querySelectorAll('canvas.ink-canvas').length).toBeGreaterThan(0);
    expect(ref.current!.getZoom()).toBe(1);
    act(() => ref.current!.zoomIn());
    expect(ref.current!.getZoom()).toBeCloseTo(1.25);
    act(() => ref.current!.fitWidth());
    expect(ref.current!.getZoom()).toBe(1);
    expect(ref.current!.canUndo).toBe(false);
    // default mode is read; one tap switches to write
    expect(getToolSettings().mode).toBe('read');
    fireEvent.click(screen.getByRole('button', { name: /Write/ }));
    expect(getToolSettings().mode).toBe('ink');
  });

  it('PencilCalibration renders an honest readout', () => {
    render(<PencilCalibration />);
    expect(screen.getByText(/do not prove Pencil behaviour/)).toBeTruthy();
    expect(screen.getByText('none yet')).toBeTruthy();
  });
});

describe('notebook components', () => {
  it('library lists notebooks and the view shows the pages', async () => {
    const { notebook } = await notebookRepository.createNotebook('Smoke notebook');
    await notebookRepository.addPage(notebook.id, 'grid');
    let opened: string | null = null;
    render(<NotebookLibrary onOpen={(id) => (opened = id)} />);
    const item = await screen.findByText('Smoke notebook');
    fireEvent.click(item);
    expect(opened).toBe(notebook.id);

    render(<NotebookView notebookId={notebook.id} />);
    await waitFor(() => expect(document.querySelectorAll('.nb-view [data-ink-page-id]')).toHaveLength(2));
    expect(screen.getAllByRole('button', { name: 'Undo' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Export PDF' })).toBeTruthy();
  });
});
