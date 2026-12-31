import { strict as assert } from "node:assert";
import {
  advance,
  bounds,
  clockState,
  frame,
  frameRates,
  frameTicks,
  frameWindow,
  nearestFrame,
  positionFor,
  resizeClock,
  setMark,
  stepTime,
  ticks,
  toggle,
} from "../src/transport.js";

export function checkTransport() {
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + " ≠ " + b);
  for (const fps of frameRates) {
    const long = { ...clockState(), d: 72 + 0.2 / fps, time: 36 };
    const page = frameWindow(long, fps, 645);
    assert.equal(page.first, 36 * fps - 20);
    assert.equal(page.span, 40);
    const marks = frameTicks(page, 645);
    assert.equal(marks[0].text, "F" + page.first);
    assert.equal(marks.at(-1).text, "F" + (page.first + 40));
    long.time += 1 / fps;
    assert.equal(frameWindow(long, fps, 645, page), page);
    long.time = long.d;
    const tail = frameWindow(long, fps, 645, page);
    assert.equal(tail.end, long.d);
    assert.equal(frame(long.time, fps, long.d), 72 * fps + 1);
    close(stepTime(long, -1, fps, true), 72);
    close(nearestFrame(long.d - 0.05 / fps, fps, long.d), long.d);
    close(nearestFrame(72 + 0.02 / fps, fps, long.d), 72);
    long.time = 0;
    assert.equal(frameWindow(long, fps, 645, tail).start, 0);
    const c = { ...clockState(), d: 1.017 };
    close(stepTime(c, 1, fps), 1 / fps);
    c.time = 1;
    const last = stepTime(c, 10, fps);
    close(last, c.d);
    c.time = last;
    close(stepTime(c, 1, fps), 0);
    c.loop = false;
    close(stepTime(c, 1, fps), c.d);
    c.time = 0.25;
    assert.ok(setMark(c, "start"));
    assert.equal(setMark(c, "end"), false);
    c.time = 0.5;
    assert.ok(setMark(c, "end"));
    assert.equal(setMark(c, "start"), false);
    close(stepTime(c, 1, fps), 0.5);
    c.loop = true;
    close(stepTime(c, 1, fps), 0.25);
    c.time = 0.25;
    close(stepTime(c, -1, fps), 0.5);
    c.time = 0;
    toggle(c, true);
    close(c.time, 0.25);
    c.rate = 2;
    advance(c, 10.04);
    close(c.time, 0.33);
    c.loop = false;
    advance(c, 1);
    close(c.time, 0.5);
    assert.equal(c.running, false);
    resizeClock(c, c.d * 2, true);
    assert.deepEqual(bounds(c), [0.5, 1]);
    close(c.time, 1);
    resizeClock(c, 0.4, false);
    assert.deepEqual(bounds(c), [0, 0.4]);
    close(c.time, 0.4);
    resizeClock(c, 0, true);
    toggle(c, true);
    assert.equal(c.running, false);
  }
  const short = { d: 0.8 },
    master = { d: 4 };
  close(positionFor("time", short, master, 0.6), 0.15);
  close(positionFor("progress", short, master, 0.6), 0.75);
  close(positionFor("single", short, short, 0.6), 0.75);
  for (const width of [150, 400, 860, 1440, 2500]) {
    for (const d of [0.01, 0.17, 0.8, 3.15, 40, 100, 123.456, 3600]) {
      const labels = ticks(d, width);
      assert.equal(labels[0].p, 0);
      assert.equal(labels.at(-1).p, 1);
      for (let i = 1; i < labels.length; i++)
        assert.ok((labels[i].p - labels[i - 1].p) * width >= 49);
    }
  }
  console.log(
    "Passed: 6 frame rates, fractional tails, range edits, multi-wrap and 40 ruler cases",
  );
}
