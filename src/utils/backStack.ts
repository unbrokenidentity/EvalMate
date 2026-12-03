const modalCloseStack: Array<() => void> = [];

export function pushBackModalHandler(handler: () => void): () => void {
  modalCloseStack.push(handler);
  return () => {
    const idx = modalCloseStack.lastIndexOf(handler);
    if (idx !== -1) {
      modalCloseStack.splice(idx, 1);
    }
  };
}

export function popBackModalHandler(): boolean {
  const top = modalCloseStack[modalCloseStack.length - 1];
  if (!top) return false;
  top();
  return true;
}