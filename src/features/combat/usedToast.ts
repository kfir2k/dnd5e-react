import { reaction } from 'mobx';
import { useEffect } from 'react';
import { eqToast, ui } from '../../store/ui';
import { undoLast } from './cards';

/** Whatever was just used says so at the foot of the screen, with Undo: for the page on screen that uses things. */
export const useUsedToast = () =>
  useEffect(
    () =>
      reaction(
        () => ui.ckUndo,
        u => {
          if (u) queueMicrotask(() => eqToast(u.msg, u.noop && !u.spent ? undefined : undoLast));
        },
      ),
    [],
  );
