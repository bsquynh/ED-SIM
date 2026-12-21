import { normalizeMedicalVi } from '@shared/medicalTtsLexicon';
import type { ChoiceTag, Vitals } from '@shared/types';

class AudioEngine {
  private ctx: AudioContext | null = null;
  private beepTimer: number | null = null;
  private enabled = true;
  private speechFallbackTimer: number | null = null;
  private currentAudio: HTMLAudioElement | null = null;
  private speechSessionId = 0;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(val: boolean): void {
    this.enabled = val;
    if (val) {
      this.ensureContext();
      this.playTone(720, 0.08, 'sine', 0.07);
    } else {
      this.stopMonitorLoop();
      this.stopSpeech();
    }
  }

  public stopSpeech(): void {
    this.speechSessionId += 1;
    if (this.speechFallbackTimer !== null) {
      window.clearTimeout(this.speechFallbackTimer);
      this.speechFallbackTimer = null;
    }
    if (this.currentAudio) {
      const a = this.currentAudio;
      this.currentAudio = null;
      a.onloadedmetadata = null;
      a.onended = null;
      a.onerror = null;
      try {
        a.pause();
        a.currentTime = 0;
        a.removeAttribute('src');
        a.load();
      } catch {
        // ignore
      }
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }

  /**
   * Play pre-generated Vietnamese neural TTS MP3 (`/assets/audio/narration/<caseId>/<nodeId>.mp3`)
   * with strict session-ID locking so two voices can NEVER overlap.
   */
  public speakClinicalText(
    text: string,
    onDone: () => void,
    caseId?: string,
    nodeId?: string,
    onAutoplayBlocked?: () => void
  ): void {
    this.stopSpeech();
    const sessionId = this.speechSessionId;
    const cleanText = normalizeMedicalVi(text);
    const MAX_READING_MS = 4800;
    const estimatedMs = Math.min(4500, Math.max(2600, cleanText.length * 45));

    let finished = false;
    const finishOnce = () => {
      if (finished || sessionId !== this.speechSessionId) return;
      finished = true;
      if (this.speechFallbackTimer !== null) {
        window.clearTimeout(this.speechFallbackTimer);
        this.speechFallbackTimer = null;
      }
      if (this.currentAudio) {
        const a = this.currentAudio;
        this.currentAudio = null;
        a.onloadedmetadata = null;
        a.onended = null;
        a.onerror = null;
        try {
          a.pause();
        } catch {
          // ignore
        }
      }
      onDone();
    };

    if (!this.enabled || !cleanText) {
      this.speechFallbackTimer = window.setTimeout(finishOnce, estimatedMs);
      return;
    }

    const fallbackToVietnameseSpeechOrTimer = () => {
      if (sessionId !== this.speechSessionId) return;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        const voices = window.speechSynthesis.getVoices();
        const viVoice = voices.find((v) => v.lang.toLowerCase().startsWith('vi'));
        if (viVoice) {
          try {
            window.speechSynthesis.cancel();
            const utter = new SpeechSynthesisUtterance(cleanText);
            utter.lang = 'vi-VN';
            utter.voice = viVoice;
            utter.rate = 1.15;
            utter.onend = finishOnce;
            utter.onerror = finishOnce;
            window.speechSynthesis.speak(utter);
            this.speechFallbackTimer = window.setTimeout(finishOnce, MAX_READING_MS);
            return;
          } catch {
            // fall through to silent reading timer
          }
        }
      }
      this.speechFallbackTimer = window.setTimeout(finishOnce, estimatedMs);
    };

    if (caseId && nodeId) {
      const audio = new Audio(
        `${import.meta.env.BASE_URL}assets/audio/narration/${caseId}/${nodeId}.mp3`
      );
      this.currentAudio = audio;

      this.speechFallbackTimer = window.setTimeout(finishOnce, 12000);

      audio.onloadedmetadata = () => {
        if (
          sessionId !== this.speechSessionId ||
          this.currentAudio !== audio ||
          !Number.isFinite(audio.duration) ||
          audio.duration <= 0
        ) {
          return;
        }
        if (audio.duration > 4.6) {
          audio.playbackRate = Math.min(1.28, audio.duration / 4.5);
        }
        const effectiveMs = Math.ceil((audio.duration / audio.playbackRate) * 1000) + 1500;
        if (this.speechFallbackTimer !== null) {
          window.clearTimeout(this.speechFallbackTimer);
        }
        this.speechFallbackTimer = window.setTimeout(finishOnce, Math.max(6000, effectiveMs));
      };

      audio.onended = () => {
        if (sessionId !== this.speechSessionId) return;
        finishOnce();
      };

      audio.onerror = () => {
        if (sessionId !== this.speechSessionId) return;
        if (this.currentAudio === audio) this.currentAudio = null;
        if (this.speechFallbackTimer !== null) {
          window.clearTimeout(this.speechFallbackTimer);
          this.speechFallbackTimer = null;
        }
        fallbackToVietnameseSpeechOrTimer();
      };

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            // If superseded while play() was pending, immediately silence this stale audio
            if (sessionId !== this.speechSessionId) {
              try {
                audio.pause();
                audio.currentTime = 0;
              } catch {
                // ignore
              }
            }
          })
          .catch((err) => {
            if (sessionId !== this.speechSessionId) return;
            if (this.currentAudio === audio) this.currentAudio = null;
            if (this.speechFallbackTimer !== null) {
              window.clearTimeout(this.speechFallbackTimer);
              this.speechFallbackTimer = null;
            }
            if (err && (err.name === 'NotAllowedError' || err.name === 'AbortError')) {
              onAutoplayBlocked?.();
              this.speechFallbackTimer = window.setTimeout(finishOnce, estimatedMs);
              return;
            }
            fallbackToVietnameseSpeechOrTimer();
          });
      }
      return;
    }

    fallbackToVietnameseSpeechOrTimer();
  }

  public ensureContext(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainVal = 0.08
  ): void {
    if (!this.enabled || !this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
    gain.gain.setValueAtTime(gainVal, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start();
    osc.stop(this.ctx.currentTime + duration);
  }

  public playShockSfx(): void {
    if (!this.enabled || !this.ctx) return;
    // Defib charge + zap discharge
    this.playTone(1250, 0.09, 'sawtooth', 0.11);
    window.setTimeout(() => this.playTone(140, 0.2, 'square', 0.14), 70);
  }

  public playChoiceFeedback(tag: ChoiceTag, shock?: boolean): void {
    if (shock) {
      this.playShockSfx();
      return;
    }
    if (tag === 'optimal') {
      this.playTone(660, 0.12, 'sine', 0.09);
      window.setTimeout(() => this.playTone(880, 0.18, 'sine', 0.09), 90);
    } else if (tag === 'suboptimal') {
      this.playTone(420, 0.18, 'triangle', 0.08);
    } else {
      this.playTone(190, 0.3, 'sawtooth', 0.09);
    }
  }

  public playCountdownTick(): void {
    this.playTone(980, 0.04, 'triangle', 0.04);
  }

  public stopMonitorLoop(): void {
    if (this.beepTimer !== null) {
      window.clearInterval(this.beepTimer);
      this.beepTimer = null;
    }
  }

  public startMonitorLoop(vitals: Vitals): void {
    this.stopMonitorLoop();
    if (!this.enabled) return;

    if (vitals.ecg === 'asystole') {
      this.beepTimer = window.setInterval(
        () => this.playTone(220, 0.45, 'sawtooth', 0.05),
        900
      );
    } else if (vitals.ecg === 'vf') {
      this.beepTimer = window.setInterval(
        () => this.playTone(680, 0.14, 'square', 0.05),
        320
      );
    } else {
      const hr = Math.max(20, Math.min(140, vitals.hr || 60));
      const intervalMs = Math.round(60000 / hr);
      this.beepTimer = window.setInterval(() => {
        const pitch = hr < 40 ? 520 : 820;
        this.playTone(pitch, 0.08, 'sine', 0.06);
      }, intervalMs);
    }
  }
}

export const audioEngine = new AudioEngine();
