// The letter: an old scroll that unrolls, set in type from the 1600s.
// It is loaded only once midnight has passed and she opens the envelope.
import '@fontsource/im-fell-english/400.css'
import '@fontsource/im-fell-english/400-italic.css'
import '@fontsource/unifrakturcook/700.css'
import './letter.css'
import { useEffect, useRef } from 'react'

/** Settles once the old typefaces are in, so the words do not change shape while she reads. */
export const ready = Promise.race([
  Promise.all(['20px "IM Fell English"', 'italic 20px "IM Fell English"', '700 40px "UnifrakturCook"'].map((f) => document.fonts.load(f, 'A'))),
  new Promise((r) => setTimeout(r, 2500)),
]).catch(() => {})

function Crown() {
  return (
    <svg className="crown" viewBox="0 0 120 62" aria-hidden>
      <path d="M14 50 L7 17 L34 33 L60 6 L86 33 L113 17 L106 50 Z" fill="#c1913b" stroke="#6b4413" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M14 50h92v8H14z" fill="#a97a2b" stroke="#6b4413" strokeWidth="2.4" strokeLinejoin="round" />
      <g fill="#8f1734" stroke="#6b4413" strokeWidth="1.6">
        <circle cx="7" cy="15" r="4.5" />
        <circle cx="60" cy="6.5" r="4.8" />
        <circle cx="113" cy="15" r="4.5" />
        <path d="M60 46c-6-4-8-7-8-10 0-5 6-5 8-1 2-4 8-4 8 1 0 3-2 6-8 10Z" />
      </g>
    </svg>
  )
}

export default function Letter({ onClose }) {
  const scroll = useRef()
  useEffect(() => scroll.current.focus({ preventScroll: true }), [])

  return (
    <article className="scroll" ref={scroll} tabIndex={-1} aria-label="A letter for Aastha">
      <div className="roller" aria-hidden />
      <div className="unroll">
        <div className="parchment">
          <div className="words">
            <Crown />
            <h2>To Aastha</h2>
            <p className="titles">Queen of Yap-Yap, Sender of Reels, First of Her Name</p>
            <p className="dated">Written on the last night of the old year, to be opened in the first hour of the new.</p>

            <p className="first">
              Let it be written that this old year kept its best gift for its very last month. It brought me you.
            </p>
            <p>
              We have met but two times. Two! And yet I loved every bit of it. The time went by too fast, and I want more
              of it.
            </p>
            <p>
              Then there are the reels. Tons of them, enough to fill a royal library. Yours are good, crazy and pure
              ragebait, chosen by a weird, crazy yap-yap queen who somehow turns out perfect in the end. And I have sent
              you more reels than I have ever sent anyone. This habit is your doing, but I like it now. Sending reels and
              reacting to yours is part of my daily life, and it is one new habit I am taking with me into the new year.
            </p>
            <p>
              And thy snaps! Each one is a small treasure, and my day gets better the moment it arrives. But the one you
              sent on the last morning of the year is the most special of them all.
            </p>
            <p>
              So here is what I wish for in the new year. More calls, until calling is simply our habit. More meetings,
              until “only two times” is a thing we laugh about. More reels, more ragebait, and all the yapping you have
              in you. I will gladly hear every word.
            </p>
            <p>
              I am truly glad to begin this year having you in my time. Stay healthy, and stay just like this: weird,
              crazy and entirely yourself.
            </p>
            <p className="decree">
              <strong>By royal decree</strong>
              No sad Aastha is allowed in this kingdom. Should she ever appear, send for me at once, and I shall come
              with reels.
            </p>
            <p className="wish">Happy New Year, <span>AASTHA</span></p>
            <svg className="seal" viewBox="0 0 64 64" aria-hidden>
              <path d="M32 3c8-2 13 3 18 7s10 9 10 17-1 14-5 20-11 12-20 13-17-1-23-7S3 40 3 31 6 15 12 10 24 5 32 3Z" fill="#8f1734" />
              <circle cx="32" cy="32" r="20.5" fill="#a81f41" stroke="#74102a" strokeWidth="1.4" />
              <path d="M32 43c-9-6-12-10-12-15 0-7 9-8 12-2 3-6 12-5 12 2 0 5-3 9-12 15Z" fill="#7d1230" />
            </svg>
          </div>
        </div>
      </div>
      <div className="roller" aria-hidden />
      <button className="fold" onClick={onClose}>Roll it back up</button>
    </article>
  )
}
