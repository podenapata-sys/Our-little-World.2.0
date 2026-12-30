import { daysBetween } from './dates';

const LINES = [
  'Of all the places to be, next to you is still the best one.',
  'Some days need a plan. Today just needs you.',
  'You are my favourite notification.',
  'Home is a person, and I found mine.',
  'If today is heavy, hand me half of it.',
  'I like us. Quietly, loudly, all the time.',
  'Tell me something small about your day. I want all of it.',
  'Distance is only a number. You are the whole sentence.',
  'I would choose you again before breakfast.',
  'Thank you for being gentle with my heart.',
  'The best part of the news is telling you.',
  'We are building something soft and strong.',
  'Your laugh fixes things you did not know were broken.',
  'Drink some water, my love. Then text me.',
  'One day we will tell this story from the same sofa.',
  'You make ordinary Tuesdays feel chosen.',
  'I saved you the last bite, in my head at least.',
  'Whatever happens today, we are on the same side.',
  'I hope something makes you smile before noon.',
  'You are allowed to rest. I will still be here.',
  'Every little thing is better with your name on it.',
  'I am proud of you, including the parts nobody sees.',
  'Two hearts, one very small world.',
  'Come closer, even if it is only on a screen.',
  'My favourite plan is any plan with you in it.',
  'You are the calm after my longest days.',
  'Let us be patient with each other today.',
  'I still get happy when I see you typing.',
];

export const dailyLine = (today: string) => LINES[((daysBetween('2026-12-15', today) % LINES.length) + LINES.length) % LINES.length];
