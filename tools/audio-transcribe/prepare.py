"""Step 1: a song's audio, its stems and its beat.

usage: prepare.py <song dir> (--url <youtube url> | --audio <file>) [--roformer] [--librosa-beats]
writes <song dir>/source.wav (44.1 kHz stereo), stems/htdemucs/source/{vocals,other,bass,drums}.wav (Demucs on the
GPU, ~2-10 s a song), beats.npy and downbeats.npy (Beat This! on the GPU, ~0.5 s; falls back to librosa if not installed).
With --roformer, replaces vocals.wav with a cleaner BS-RoFormer vocal stem (helpful on solo vocal + acoustic guitar
recordings; htdemucs bass/other stems are still kept for chord detection).
"""
import argparse, os, pathlib, shutil, subprocess, sys, numpy as np, imageio_ffmpeg, librosa

# Beat This! marks the onset attack ~40 ms earlier than spectral peaks (measured across six songs: -32..-51 ms vs
# librosa). Adding +40 ms aligns sung vowel onsets cleanly with the eighth-note grid in make_sheet.py.
BEAT_THIS_SHIFT_S = 0.040


def fill_missed_beats(beats):
    """Interpolate any k*median gaps where dbn=False skipped a quiet beat."""
    if len(beats) < 3:
        return beats
    med = float(np.median(np.diff(beats)))
    out = [float(beats[0])]
    for b in beats[1:]:
        gap = float(b) - out[-1]
        k = int(round(gap / med))
        if k >= 2:
            for j in range(1, k):
                out.append(out[-1] + gap / k)
        out.append(float(b))
    return np.array(out, dtype=np.float64)


def track_beats(src_wav, d, force_librosa=False):
    if not force_librosa:
        try:
            import torch
            from beat_this.inference import File2Beats
            dev = 'cuda' if torch.cuda.is_available() else 'cpu'
            f2b = File2Beats(checkpoint_path='final0', device=dev, dbn=False)
            beats, downbeats = f2b(str(src_wav))
            if len(beats) >= 4:
                beats = fill_missed_beats(beats) + BEAT_THIS_SHIFT_S
                downbeats = np.asarray(downbeats, dtype=np.float64) + BEAT_THIS_SHIFT_S
                np.save(d / 'beats.npy', beats)
                np.save(d / 'downbeats.npy', downbeats)
                bpm = 60.0 / float(np.median(np.diff(beats)))
                return bpm, len(beats), len(downbeats), 'Beat This!'
        except ImportError:
            pass
    y, sr = librosa.load(src_wav, sr=22050)
    tempo, beats = librosa.beat.beat_track(y=y, sr=sr, units='time')
    np.save(d / 'beats.npy', beats)
    (d / 'downbeats.npy').unlink(missing_ok=True)
    return float(np.atleast_1d(tempo)[0]), len(beats), 0, 'librosa'


def separate_roformer_vocals(src_wav, stems_dir, env):
    os.environ['PATH'] = env['PATH']
    from audio_separator.separator import Separator
    tmp = stems_dir / '_roformer_tmp'
    tmp.mkdir(parents=True, exist_ok=True)
    try:
        sep = Separator(output_dir=str(tmp), output_format='WAV',
                        model_file_dir=str(pathlib.Path.home() / '.cache/audio-separator-models'),
                        use_autocast=True, mdxc_params={'batch_size': 4, 'overlap': 2})
        sep.load_model('model_bs_roformer_ep_317_sdr_12.9755.ckpt')
        out_files = sep.separate(str(src_wav))
        voc = next(f for f in out_files if '(Vocals)' in f)
        voc_p = pathlib.Path(voc) if pathlib.Path(voc).is_absolute() else tmp / voc
        shutil.move(str(voc_p), str(stems_dir / 'vocals.wav'))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


ap = argparse.ArgumentParser()
ap.add_argument('dir')
g = ap.add_mutually_exclusive_group(required=True)
g.add_argument('--url')
g.add_argument('--audio')
ap.add_argument('--roformer', action='store_true', help='replace vocals.wav with BS-RoFormer (solo vocal + acoustic)')
ap.add_argument('--librosa-beats', action='store_true', help='use librosa beat tracker instead of Beat This!')
a = ap.parse_args()
d = pathlib.Path(a.dir); d.mkdir(parents=True, exist_ok=True)
bin_ = pathlib.Path(sys.executable).parent; ff = imageio_ffmpeg.get_ffmpeg_exe()
if a.url:
    subprocess.run([str(bin_ / 'yt-dlp'), '-f', 'bestaudio', '-o', str(d / 'download.%(ext)s'), '--ffmpeg-location', ff, a.url], check=True)
    src = next(d.glob('download.*'))
else:
    src = pathlib.Path(a.audio)
subprocess.run([ff, '-y', '-loglevel', 'error', '-i', str(src), '-ar', '44100', '-ac', '2', str(d / 'source.wav')], check=True)
env = {'PATH': f"{pathlib.Path(ff).parent}:{bin_}:/usr/bin:/bin"}
subprocess.run([sys.executable, '-m', 'demucs', '-n', 'htdemucs', '-d', 'cuda', '-o', str(d / 'stems'), str(d / 'source.wav')], check=True, env=env)
if a.roformer:
    separate_roformer_vocals(d / 'source.wav', d / 'stems/htdemucs/source', env)
bpm, n_beats, n_db, tracker = track_beats(d / 'source.wav', d, force_librosa=a.librosa_beats)
dur = librosa.get_duration(path=str(d / 'source.wav'))
print(f'{dur:.0f} s, tempo {bpm:.0f} BPM, {n_beats} beats, {n_db} downbeats ({tracker})')
