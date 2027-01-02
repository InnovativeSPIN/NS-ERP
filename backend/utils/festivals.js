// What ispin wears and says on festival days. Change a date here and restart: no new app is needed.
// `days` are month-day ranges that stay the same every year; `on` are the dates that move, by year.
// ponytail: `on` is filled to 2028, add a line per year after that. Ramzan and Bakrid follow the moon: correct them if the holiday is declared for another day.
import { todayLocal } from './dates.js';

const FESTIVALS = [
  { key: 'newyear', outfit: 'party', name: 'New Year', greeting: 'Happy New Year! 🎉', fall: ['🎉', '🎊', '✨'], days: ['12-31', '01-05'], lines: ['New year, new me. Same batteries.', 'My resolution: 100% attendance. Yours?'] },
  { key: 'pongal', outfit: 'pongal', name: 'Pongal', greeting: 'Pongalo Pongal! 🌾', fall: ['🌾', '🌞', '🎋'], days: ['01-13', '01-17'], lines: ['Is the pot boiling over yet? Pongalo Pongal!', 'I ate the sugarcane. And the stick. 🎋'] },
  { key: 'republic', outfit: 'tricolour', name: 'Republic Day', greeting: 'Happy Republic Day! Jai Hind 🇮🇳', fall: ['🧡', '🤍', '💚'], days: ['01-25', '01-26'], lines: ['Standing straight for the parade!'] },
  { key: 'womens', outfit: 'flowers', name: "Women's Day", greeting: "Happy Women's Day! 🌸", fall: ['🌸', '🌷'], days: ['03-08', '03-08'], lines: ['To every woman who runs this campus: thank you!'] },
  { key: 'ramzan', outfit: 'moon', name: 'Ramzan', greeting: 'Eid Mubarak! 🌙', fall: ['🌙', '⭐'], on: { 2027: ['2027-03-09', '2027-03-11'], 2028: ['2028-02-26', '2028-02-28'] }, lines: ['Wishing you peace and plenty of biryani.'] },
  { key: 'holi', outfit: 'colours', name: 'Holi', greeting: 'Happy Holi! 🎨', fall: ['🔴', '🟡', '🟢', '🔵', '🟣'], on: { 2027: ['2027-03-22', '2027-03-22'], 2028: ['2028-03-10', '2028-03-11'] }, lines: ['Who threw that? I just had a wash!'] },
  { key: 'easter', outfit: 'bunny', name: 'Easter', greeting: 'Happy Easter! 🐣', fall: ['🥚', '🐣'], on: { 2027: ['2027-03-28', '2027-03-28'], 2028: ['2028-04-16', '2028-04-16'] }, lines: ['I hid an egg in your timetable. Find it!'] },
  { key: 'tamilnewyear', outfit: 'flowers', name: 'Tamil New Year', greeting: 'Iniya Tamil Puthandu Vazhthukkal! 🌼', fall: ['🌼', '🥭'], days: ['04-13', '04-14'], lines: ['Mango pachadi: sweet, sour and bitter, like exams.'] },
  { key: 'bakrid', outfit: 'moon', name: 'Bakrid', greeting: 'Bakrid Mubarak! 🌙', fall: ['🌙', '⭐'], on: { 2027: ['2027-05-16', '2027-05-17'], 2028: ['2028-05-04', '2028-05-05'] }, lines: ['Wishing you and your family a blessed day.'] },
  { key: 'independence', outfit: 'tricolour', name: 'Independence Day', greeting: 'Happy Independence Day! Jai Hind 🇮🇳', fall: ['🧡', '🤍', '💚'], days: ['08-14', '08-15'], lines: ['Sweets after the flag hoisting? I am first in line!'] },
  { key: 'teachers', outfit: 'scholar', name: "Teachers' Day", greeting: "Happy Teachers' Day! 🎓", fall: ['🎓', '📚', '🌹'], days: ['09-05', '09-05'], lines: ['Thank you, teachers! I still owe you one assignment.'] },
  { key: 'vinayagar', outfit: 'flowers', name: 'Vinayagar Chathurthi', greeting: 'Happy Vinayagar Chathurthi! 🌺', fall: ['🌺', '🌼'], on: { 2027: ['2027-09-03', '2027-09-04'], 2028: ['2028-08-22', '2028-08-23'] }, lines: ['Kozhukattai count today: eleven. No regrets.'] },
  { key: 'onam', outfit: 'flowers', name: 'Onam', greeting: 'Happy Onam! 🌼', fall: ['🌼', '🌸'], on: { 2027: ['2027-09-12', '2027-09-12'], 2028: ['2028-09-01', '2028-09-01'] }, lines: ['26 dishes on one leaf? Challenge accepted.'] },
  { key: 'engineers', outfit: 'scholar', name: "Engineers' Day", greeting: "Happy Engineers' Day! ⚙️", fall: ['⚙️', '🔧', '💡'], days: ['09-15', '09-15'], lines: ['An engineer built me. Good choice, engineer.'] },
  { key: 'ayudha', outfit: 'flowers', name: 'Ayudha Pooja', greeting: 'Happy Ayudha Pooja! 🌼', fall: ['🌼', '🪔'], on: { 2027: ['2027-10-08', '2027-10-09'], 2028: ['2028-09-26', '2028-09-27'] }, lines: ['I am also a tool. Where is my garland? Oh, here!'] },
  { key: 'deepavali', outfit: 'party', name: 'Deepavali', greeting: 'Happy Deepavali! 🪔', fall: ['🎆', '🪔', '✨'], on: { 2027: ['2027-10-27', '2027-10-29'], 2028: ['2028-10-16', '2028-10-17'] }, lines: ['BOOM! …sorry, that was me.', 'One more murukku and my lid will not close.'] },
  { key: 'childrens', outfit: 'party', name: "Children's Day", greeting: "Happy Children's Day! 🎈", fall: ['🎈', '🍭'], days: ['11-14', '11-14'], lines: ['I am the youngest one on this campus. Today is my day!'] },
  { key: 'xmas', outfit: 'santa', name: 'Christmas', greeting: 'Merry Christmas! 🎄', fall: ['❄️', '❄️', '❄️', '⛄'], days: ['12-20', '12-30'], lines: ['Ho ho ho! Have you been good this semester?', 'Brrr! Who left the AC on? Oh, it is snow.'] },
];

const on = (f, day) => {
  if (f.on) { const [from, to] = f.on[day.slice(0, 4)] || []; return Boolean(from) && day >= from && day <= to; }
  const [from, to] = f.days, d = day.slice(5);
  return from <= to ? d >= from && d <= to : d >= from || d <= to; // the new year range runs over the year end
};

/** The festival on that day (YYYY-MM-DD), or null. */
export const festivalOn = (day = todayLocal()) => {
  const f = FESTIVALS.find((x) => on(x, day));
  return f ? { key: f.key, outfit: f.outfit, greeting: f.greeting, fall: f.fall, lines: f.lines } : null;
};
