import { examples } from './samples.mjs';

const $ = id => document.getElementById(id);
let index = 0;
let revealed = false;
const dots = examples.map(() => document.createElement('span'));
$('dots').append(...dots);

function draw() {
  const card = examples[index];
  $('picture').setAttribute('href', '/assets/space.svg#' + card.icon);
  $('counter').textContent = String(index + 1).padStart(2, '0') + ' / ' + String(examples.length).padStart(2, '0');
  $('prompt').textContent = revealed ? card.answer : card.question;
  $('face').classList.toggle('answer', revealed);
  $('flip').querySelector('span').textContent = revealed ? 'Show question' : 'Reveal answer';
  dots.forEach((dot, i) => dot.classList.toggle('current', i === index));
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    $('face').animate([{ opacity: 0.4, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], 180);
  }
}

function move(step) {
  index = (index + step + examples.length) % examples.length;
  revealed = false;
  draw();
}

$('prev').onclick = () => move(-1);
$('next').onclick = () => move(1);
$('flip').onclick = () => { revealed = !revealed; draw(); };
document.querySelector('.demo').addEventListener('keydown', event => {
  if (event.key === 'ArrowLeft') move(-1);
  if (event.key === 'ArrowRight') move(1);
});
draw();
