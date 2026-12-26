// Whose a turn of the wheel is, where lists that scroll by themselves are in a page that scrolls too: the one's it began on, till the wheel has
// rested. So a swipe through a column stops at its last card and the next one moves the page, and a page that's moving goes on moving when a
// column comes under the pointer.
//
// Herdr has a list under the pointer take every turn, and nothing can take one from it but the list not scrolling. So the columns let go
// (`isPages`) as the page begins to move, in the frame it first moves in, and take the wheel again once it rests.

export const RESTS_MS = 250; // As a row of tabs has it (shared/tab-strip.js).
const PAGE = "the page";

export class Turns {
  constructor() {
    this.whose = null;
    this.at = 0;
    this.isPages = false; // Whether the columns have let go.
  }
  get now() {
    return Date.now() - this.at < RESTS_MS ? this.whose : null;
  }
  // The wheel turned over the list `id`, which goes on that way if it `can`. Says whether this turn is its own. One the pointer came to while another
  // list still had the wheel begins anew.
  over(id, can) {
    const { now } = this;
    this.whose = now === PAGE || (now !== id && !can) ? PAGE : id;
    this.at = Date.now();
    return this.whose === id;
  }
  // The page heard one, so it's moving. `tells` has the lists drawn again as they let go and as they take it back.
  onPage(cx, tells) {
    this.whose = PAGE;
    this.at = Date.now();
    if (this.isPages) return;
    this.isPages = true;
    tells(cx);
    const rests = (cx) => {
      const left = this.at + RESTS_MS - Date.now();
      if (this.whose === PAGE && left > 0) return void cx.timer.after(left, rests);
      this.isPages = false;
      tells(cx);
    };
    cx.timer.after(RESTS_MS, rests);
  }
}
