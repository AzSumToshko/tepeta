// Localised texts for push notifications (Bulgarian + English).
import { config } from './config.js';

const T = {
  en: {
    newEvent: '{emoji} {creator}: {title}',
    newEventBody: '{when}{where} — are you in?',
    newPoll: '🗓️ {creator}: {title}',
    newPollBody: 'Vote for the dates that work for you',
    spontaneous: '🔥 {creator}: {title}',
    spontaneousBody: 'Spontaneous plan{when} — who\'s in?',
    rsvp: '{name}: {status} — {title}',
    going: 'going ✅', maybe: 'maybe 🤔', no: 'can\'t ❌', waitlist: 'on waitlist ⏳',
    confirmed: '✅ It\'s on! {title}',
    confirmedBody: '{n} people going · {when}',
    cancelled: '❌ Cancelled: {title}',
    cancelledBody: '{name} cancelled the plan',
    updated: '✏️ Plan changed: {title}',
    dateLocked: '📅 Date picked: {title}',
    dateLockedBody: '{when} — tap to confirm you\'re in',
    comment: '💬 {name} · {title}',
    reminder24: '⏰ Tomorrow: {title}',
    reminder2h: '⏰ In 2 hours: {title}',
    nudge: '👀 {title} — are you coming?',
    nudgeBody: '{name} is waiting for your answer',
    deadline: '⌛ Last call: {title}',
    deadlineBody: 'Answers close {when}',
    pollNew: '📊 {creator} asks: {question}',
    pollNewBody: 'Tap to vote',
    expense: '💸 {payer} paid {amount} — {desc}',
    expenseBody: 'Your share: {share}',
    settled: '🤝 {name} paid you back {amount}',
    birthday: '🎂 Today is {name}\'s birthday!',
    birthdayBody: 'Send some love — or plan a party 🎉',
    ride: '🚗 {name} has {seats} free seats for {title}',
    spot: '🎟️ A spot opened up — you\'re in for {title}!',
    welcome: '👋 {name} joined the crew!',
    welcomeBody: 'Say hi when you plan the next thing',
    test: '🔔 Notifications work!',
    testBody: 'You\'ll get pinged when the crew plans something.',
    rescue: '🆘 {title} needs {n} more people',
    rescueBody: '{when} — save the plan?',
  },
  bg: {
    newEvent: '{emoji} {creator}: {title}',
    newEventBody: '{when}{where} — идваш ли?',
    newPoll: '🗓️ {creator}: {title}',
    newPollBody: 'Гласувай за датите, които ти пасват',
    spontaneous: '🔥 {creator}: {title}',
    spontaneousBody: 'Спонтанен план{when} — кой е навит?',
    rsvp: '{name}: {status} — {title}',
    going: 'идва ✅', maybe: 'може би 🤔', no: 'не може ❌', waitlist: 'в чакащи ⏳',
    confirmed: '✅ Става! {title}',
    confirmedBody: '{n} души идват · {when}',
    cancelled: '❌ Отменено: {title}',
    cancelledBody: '{name} отмени плана',
    updated: '✏️ Промяна в плана: {title}',
    dateLocked: '📅 Избрана дата: {title}',
    dateLockedBody: '{when} — потвърди, че идваш',
    comment: '💬 {name} · {title}',
    reminder24: '⏰ Утре: {title}',
    reminder2h: '⏰ След 2 часа: {title}',
    nudge: '👀 {title} — идваш ли?',
    nudgeBody: '{name} чака отговор от теб',
    deadline: '⌛ Последен шанс: {title}',
    deadlineBody: 'Отговорите се затварят {when}',
    pollNew: '📊 {creator} пита: {question}',
    pollNewBody: 'Натисни, за да гласуваш',
    expense: '💸 {payer} плати {amount} — {desc}',
    expenseBody: 'Твоят дял: {share}',
    settled: '🤝 {name} ти върна {amount}',
    birthday: '🎂 Днес е рожденият ден на {name}!',
    birthdayBody: 'Пожелай нещо хубаво — или организирай парти 🎉',
    ride: '🚗 {name} има {seats} свободни места за {title}',
    spot: '🎟️ Освободи се място — вътре си за {title}!',
    welcome: '👋 {name} се присъедини към групата!',
    welcomeBody: 'Поздрави го/я при следващия план',
    test: '🔔 Известията работят!',
    testBody: 'Ще получаваш известие, когато групата планира нещо.',
    rescue: '🆘 {title} има нужда от още {n} души',
    rescueBody: '{when} — ще спасиш ли плана?',
  },
};

export function m(user, key, vars = {}) {
  const lang = user?.lang === 'en' ? 'en' : 'bg';
  const tpl = T[lang][key] ?? T.en[key] ?? key;
  return tpl.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
}

export function fmtWhen(user, ts) {
  if (!ts) return '';
  const lang = user?.lang === 'en' ? 'en-GB' : 'bg-BG';
  return new Intl.DateTimeFormat(lang, {
    timeZone: config.timezone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  }).format(new Date(ts));
}

export function fmtMoney(cents) {
  return `${(cents / 100).toFixed(2).replace(/\.00$/, '')} €`;
}
