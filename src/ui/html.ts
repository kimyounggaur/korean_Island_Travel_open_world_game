/** HTML 글자로 쓰기 전에 걸러 내는 함수. 이름·소개글처럼 바깥에서 온 글은 모두 이것을 거친다. */
export const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
