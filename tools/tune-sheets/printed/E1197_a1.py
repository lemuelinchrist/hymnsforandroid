# E1197 (God is light, and in Him there is no darkness at all!), the printed hymnal tune ("As Light"), F major 4/4: the verse and the whole
# call-and-response chorus. Read from the straight rescans (two photos, 2026-12-07): pitches against straightened staves, rhythm by eye.
# Bars: 1 = pickup 'God is' (2 beats), 2-15 = verse (bar 15 ends with the chorus pickup 'In the'), 16-23 = chorus (23 is a 2-beat bar).
# The chorus has two text lines (Brothers/Sisters/Everyone answering each other); the sheet carries them woven in time order on the one melody:
# "In the light, We are walking - Fellowship, We're enjoying; And the blood Of God's Son Is cleansing us from sin. We confess, He is faithful To
# forgive - He is righteous. What a joy! We are cleansed From ev'ry sin!". Voices are written bar by bar (S/A/T/B each with its own rhythm).
HYMN = 'E1197'; SHEET = 'E1197_a1'; NAME = 'Printed hymnal'; KEY = '1f'; METER = (4, 4); BPM = 100
TUNE = '3212343253321'
_BARS = [
 # pickup
 ('A4/1:God G4/1:is',                 'C4/2',          'Bb3/2',         'C3/2'),
 # verse, line 1 (page 1, system 1)
 ('F4/3:light, G4/.5:and A4/.5:in',   'C4/4',          'A3/4',          'F3/4'),
 ('Bb4/1:Him A4/1:there G4/1.5:is C4/.5:no', 'D4/2 E4/2', 'Bb3/2 G3/2', 'Bb2/2 C3/2'),
 ('A4/2:dark- A4/1.5:-ness G4/.5:at', 'C4/2 C#4/2',    'A3/2 E3/2',     'F3/2 A2/2'),
 ('F4/4:all!',                        'D4/4',          'A3/4',          'D3/2 C3/2'),
 # line 2 (system 2)
 ('r/1 F4/1:Oh, F4/1:how D4/1:we',    'r/1 D4/2 D4/1', 'F3/4',          'Bb2/4'),
 ('E4/1:love E4/1:with- E4/1:-in G4/1:His', 'C4/4',     'G3/4',          'C3/2 D3/1 E3/1'),
 ('F4/2:pres- F4/1.5:-ence G4/.5:to', 'C4/2 C4/1.5 E4/.5', 'A3/2 A3/1.5 G3/.5', 'F3/2 F3/1.5 C3/.5'),
 ('A4/2:dwell! A4/1:In G4/1:this',    'F4/2 E4/2',     'C4/2 Bb3/2',    'F3/2 C3/2'),
 # line 3 (system 3)
 ('F4/3:light G4/.5:we A4/.5:en-',    'C4/4',          'A3/4',          'F3/4'),
 ('Bb4/1:-joy A4/1:a G4/1.5:con- C5/.5:-stant', 'D4/2 E4/2', 'Bb3/2 G3/2', 'Bb2/2 C3/2'),
 ('A4/2:cleans- A4/1.5:-ing G4/.5:with-', 'F4/2 C#4/2', 'C4/2 E3/2',     'F3/2 A2/2'),
 # line 4 (system 4)
 ('F4/3:-in F4/1:From',               'D4/3 F4/1',     'A3/4',          'D3/3 C3/1'),
 ('F4/2:ev- E4/1:-\'ry G4/1',         'C4/2 Bb3/2',    'A3/2 G3/2',     'C3/4'),
 ('F4/2:sin! r/1 G4/.5:In A4/.5:the', 'C4/2 r/2',      'A3/2 r/2',      'F3/2 r/2'),
 # chorus (page 2)
 ('Bb4/1:light, Bb4/.5:We A4/.5:are G4/.5:walk- G4/.5:-ing C5/.5:Fel- Bb4/.5:-low-', 'D4/2 E4/2', 'Bb3/2 C4/2', 'Bb2/2 C3/2'),
 ('A4/1:-ship, A4/.5:We\'re G4/.5:en- F4/.5:-joy- F4/.5:-ing; F4/.5:And F4/.5:the', 'F4/2 D4/2', 'C4/2 A3/2', 'F3/1 E3/1 D3/2'),
 ('D4/1:blood D4/.5:Of F4/.5:God\'s E4/.5:Son E4/.5:Is E4/.5:cleans- G4/.5:-ing', 'Bb3/2 C4/2', 'F3/2 G3/2', 'Bb2/2 C3/2'),
 ('F4/1:us G4/1:from A4/1:sin. G4/.5:We A4/.5:con-', 'F4/1 E4/1 F4/1 r/1', 'A3/1 G3/1 C4/1 r/1', 'F3/1 C3/1 F3/1 r/1'),
 ('Bb4/1:fess, Bb4/.5:He A4/.5:is G4/.5:faith- G4/.5:-ful C5/.5:To Bb4/.5:for-', 'D4/2 E4/2', 'Bb3/2 G3/2', 'Bb2/2 C3/2'),
 ('A4/1:give A4/.5:He G4/.5:is F4/.5:right- F4/.5:-eous. F4/.5:What F4/.5:a', 'F4/2 D4/2', 'C4/2 A3/2', 'F3/1 E3/1 D3/1 C3/1'),
 ('G4/1:joy! G4/.5:We F4/.5:are E4/.5:cleansed E4/.5:From F4/.5:ev- G4/.5:-\'ry', 'D4/2 C4/2', 'F3/2 G3/2', 'Bb2/2 C3/2'),
 ('F4/2:sin!',                        'C4/2',          'A3/2',          'F3/2'),
]
S = [b[0] for b in _BARS]
A = [bar(b[1]) for b in _BARS]
T = [bar(b[2]) for b in _BARS]
B = [bar(b[3]) for b in _BARS]
ORIGINAL = {1: '1 C7', 2: '1 F', 3: '1 B♭, 3 C', 4: '1 F, 3 A', 5: '1 Dm, 3 Dm/C', 6: '1 B♭', 7: '1 C, 3 C/D, 4 C/E', 8: '1 F, 4 C',
  9: '1 F, 3 C7', 10: '1 F', 11: '1 B♭, 3 C', 12: '1 F, 3 A', 13: '1 Dm, 4 Dm/C', 14: '1 F/C, 3 C7', 15: '1 F',
  16: '1 B♭, 3 C', 17: '1 F, 2 C/E, 3 Dm', 18: '1 B♭, 3 C', 19: '1 F, 2 C, 3 F', 20: '1 B♭, 3 C', 21: '1 F, 2 C/E, 3 Dm, 4 Dm7',
  22: '1 B♭6, 3 C', 23: '1 F'}
MEDIUM = {1: '1 C7', 2: '1 F', 3: '1 B♭, 3 C', 4: '1 F, 3 A', 5: '1 Dm', 6: '1 B♭', 7: '1 C', 8: '1 F', 9: '1 F, 3 C7', 10: '1 F',
  11: '1 B♭, 3 C', 12: '1 F, 3 A', 13: '1 Dm', 14: '1 F, 3 C7', 15: '1 F', 16: '1 B♭, 3 C', 17: '1 F, 3 Dm', 18: '1 B♭, 3 C', 19: '1 F, 2 C, 3 F',
  20: '1 B♭, 3 C', 21: '1 F, 3 Dm', 22: '1 B♭, 3 C', 23: '1 F'}
