/** Shared easing and timing tokens, so every animation reads as one system. */
export const EASE_OUT = [0.22, 1, 0.36, 1] as const;
export const EASE_DRAWER = [0.16, 1, 0.3, 1] as const;
export const VIEWPORT_ONCE = { once: true, amount: 0.15 } as const;

/** Tactile press feedback for buttons, preset pills and switches: lift on hover, settle on tap. */
export const PRESS = {
  whileHover: { y: -1.5, transition: { duration: 0.14, ease: EASE_OUT } },
  whileTap: { scale: 0.985, transition: { duration: 0.09 } },
} as const;

/** Spring used whenever a geometry or indicator follows the user's input. */
export const SPRING_FOLLOW = { type: "spring", stiffness: 320, damping: 28 } as const;
