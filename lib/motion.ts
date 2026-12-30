export const editorialEase = [0.22, 0.75, 0.25, 1] as const;

export function entrance(index: number, reduced: boolean, scroll = false) {
  const visible = { opacity: 1, y: 0 };
  return {
    initial: reduced || index > 12 ? false as const : { opacity: 0.01, y: 10 },
    ...(scroll ? { whileInView: visible, viewport: { once: true, amount: 0.15 } } : { animate: visible }),
    transition: { duration: reduced ? 0 : scroll ? 0.46 : 0.32, delay: reduced ? 0 : Math.min(index, 5) * 0.045, ease: editorialEase },
  };
}
