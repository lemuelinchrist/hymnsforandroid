\version "2.24.3"

% Copied from ly/piano/C468.ly with English lyrics for BF316

#(set-global-staff-size 16.000)

\paper {
  #(set-paper-size "letter")
  left-margin = 12.7\mm
  right-margin = 8.89\mm
  top-margin = 9.00\mm
  bottom-margin = 12.50\mm
  indent = 0
  #(define fonts
     (set-global-fonts
       #:roman "Century Schoolbook L"
       #:sans "sans-serif"
       #:factor (/ staff-height pt 20)))
  bookTitleMarkup = \markup \column {
    \fill-line {
      \null
      \override #'(baseline-skip . 3.5) \center-column {
        \fontsize #3 \bold \fromproperty #'header:title
        \bold \fromproperty #'header:subtitle
      }
      \raise #-8.1 \fontsize #8.5 \fromproperty #'header:opus
    }
    \vspace #0.84
  }
  system-system-spacing = #'((basic-distance . 12.55) (minimum-distance . 12.55) (padding . 0) (stretchability . 0))
  score-markup-spacing = #'((basic-distance . 14.99) (minimum-distance . 14.99) (padding . 0) (stretchability . 0))
  scoreTitleMarkup = ##f
  tagline = \markup \line { \hspace #1.84 \override #'(font-name . "Trebuchet MS") "www.hymnal.net" }
}

\header {
  title = "If I would only stray a bit"
  subtitle = "The Way of the Cross — The Way of Following the Lord"
  opus = ""
}

global = {
  \key g \major
  \time 3/4
  \autoBeamOff
  \partial 4
}

melody = {
  \clef treble
  \global
  g'4 | b'2 a'4 | g'2 e'4 | d'2 e'4 | g'2 a'4 | b'2 a'4 | b'4( d''4) b'4 \break | a'2 a'4 | b'2 a'4 | g'2 e'4 | d'2 b4 | d'2 a'4 | b'4( d''4) b'4 | a'4.( g'8) a'4 | g'2.~ | g'2 r4 \bar "|."
}

harmonies = \chordmode {
  \global
  g4 | s2 s4 | c2 s4 | g2 s4 | c2 s4 | g2 s4 | g4/b s4 s4 | d2 s4 | g2 s4 | c2 s4 | g2/b s4 | d2 s4 | g4 s4 s4 | d4.:7 s8 s4 | g2 c4/g | g2 s4 |
}

verseOne = \lyricmode {
  \set ignoreMelismata = ##t \set stanza = "1." "If" "I" "would" "on" -- "ly" "stray" "a" "bit" "Then" "ease" "my" "lot" _ "would" "be;" "But" "I" "re" -- "call" "how" "Christ" "my" "Lord" "Did" "suf" -- _ "fer" "faith" -- _ "ful" -- "ly." _
}

\score {
  <<
    \new ChordNames \with {
      \override ChordName.font-size = #-1
      majorSevenSymbol = \markup { "maj7" }
    } \harmonies
    \new Staff { \melody }
    \addlyrics { \verseOne }
  >>
  \layout {
    \context {
      \Score
      \override RehearsalMark.font-size = #0
      \override RehearsalMark.font-series = #'medium
      \override RehearsalMark.self-alignment-X = #CENTER
    }
    \context {
      \Staff
      \override TextScript.self-alignment-X = #CENTER
    }
    \context {
      \Lyrics
      \override LyricHyphen.minimum-distance = #0.6
      \override LyricSpace.minimum-distance = #2.5
    }
    \context {
      \Score
      % line breaks come only from the explicit break marks (one per original system)
      \override NonMusicalPaperColumn.line-break-permission = ##f
    }
  }
}

\markup {
  \fill-line {
    \left-column {
      \line { \bold "2." \column { "The world I have forever left" "And severed all its ties;" "The way may yet more narrow grow" "And all against me rise." } }
      \vspace #0.88
      \line { \bold "3." \column { "But though the worldings glare in rage;" "I seek His smiling face." "Though outward glory others choose-" "I, His \"well done\" through grace." } }
      \vspace #0.88
      \line { \bold "4." \column { "My heart's desire is not for fame" "Nor profit in these days;" "I humbly wish to serve my Lord" "And gain that day His praise." } }
      \vspace #0.88
      \line { \bold "5." \column { "Unto the judgement seat of Christ" "I daily look away;" "May all my living and my work" "Abide the fire that day." } }
      \vspace #0.88
      \line { \bold "6." \column { "You may your reputation hold," "Wealth, friends, and glory gain;" "You may win all success and praise," "A following great obtain." } }
    }
    \left-column {
      \line { \bold "7." \column { "But I would be but lonely, poor," "With no prosperity;" "My heart desires to follow Him" "And finish faithfully." } }
      \vspace #0.88
      \line { \bold "8." \column { "My Lord, when here on earth, I know," "Gained nothing but the cross." "I only hope to be like Him" "And for Him suffer loss." } }
      \vspace #0.88
      \line { \bold "9." \column { "My glory's in the coming age," "Today I'll patient be." "I'd ne'er enjoy ahead of Him" "This world's prosperity." } }
      \vspace #0.88
      \line { \bold "10." \column { "That day I shall receive the crown," "He'll wipe away my tears." "So faithfully I'll journey on" "Till He at length appears." } }
    }
  }
}
