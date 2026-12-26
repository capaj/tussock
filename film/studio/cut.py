"""The cut: which shot runs from which beat to which. A beat is 0.4 s = 24 pictures; beat 0 is second 14 of the film."""
BEAT, LEAD, GAME = 24, 12, 14.0
CUT = [('wake', 0, 8), ('mine', 8, 12), ('cart', 12, 16), ('craft', 16, 24), ('pegasus', 24, 28), ('build', 28, 38), ('horde', 38, 44),
       ('faces', 44, 48), ('slash', 48, 52), ('melee', 52, 58), ('golem', 58, 61), ('ender', 61, 65), ('warden', 65, 69), ('king', 69, 73),
       ('bow', 73, 76), ('field', 76, 80), ('fuse', 80, 86), ('run', 86, 92), ('boom', 92, 97), ('chase', 97, 103), ('gate', 103, 107),
       ('nether', 107, 112), ('eyes', 112, 114), ('end', 114, 117), ('clash', 117, 119.5)]
SECONDS = lambda beat: GAME + beat * 0.4
