import React, { useState, useRef, useEffect } from 'react';

function AudioPlayerModal({ isOpen, onClose, call, campaignName, show, onHide }) {
  const modalOpen = isOpen !== undefined ? isOpen : show;
  const handleModalClose = onClose || onHide;

  const audioRef = useRef(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.5);
  const [playbackRate, setPlaybackRate] = useState(1);
  const SPEED_OPTIONS = [1, 1.25, 1.5, 2];

  // Reset states when the target call object changes
  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, [call]);

  // Clean closure handler
  const handleClose = () => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setIsPlaying(false);
    if (handleModalClose) {
      handleModalClose();
    }
  };

  const togglePlayPause = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      audioRef.current.play()
        .then(() => setIsPlaying(true))
        .catch(err => console.error('Audio play failed:', err));
    }
  };

  const handleTimeUpdate = () => {
    if (audioRef.current) {
      setCurrentTime(audioRef.current.currentTime);
    }
  };

  const handleLoadedMetadata = () => {
    if (audioRef.current) {
      setDuration(audioRef.current.duration);
      audioRef.current.playbackRate = playbackRate;
    }
  };

  const handleCycleSpeed = () => {
    const currentIndex = SPEED_OPTIONS.indexOf(playbackRate);
    const nextSpeed = SPEED_OPTIONS[(currentIndex + 1) % SPEED_OPTIONS.length];
    setPlaybackRate(nextSpeed);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextSpeed;
    }
  };

  const handleAudioEnded = () => {
    setIsPlaying(false);
    setCurrentTime(0);
  };

  const handleProgressChange = (e) => {
    const newTime = parseFloat(e.target.value);
    if (audioRef.current) {
      audioRef.current.currentTime = newTime;
      setCurrentTime(newTime);
    }
  };

  const handleVolumeChange = (e) => {
    const newVolume = parseFloat(e.target.value);
    setVolume(newVolume);
    if (audioRef.current) {
      audioRef.current.volume = newVolume;
    }
  };

  const formatAudioTime = (time) => {
    if (isNaN(time)) return '0:00';
    const mins = Math.floor(time / 60);
    const secs = Math.floor(time % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const formatDuration = (seconds) => {
    if (!seconds) return '0s';
    if (seconds < 60) return `${seconds}s`;
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}m ${secs}s`;
  };

  if (!modalOpen || !call) return null;

  return (
    <div className="audio-player-backdrop" onClick={handleClose}>
      <div className="audio-player-modal animate-glow" onClick={(e) => e.stopPropagation()}>
        <div className="audio-modal-header d-flex justify-content-between align-items-center mb-3">
          <h5 className="modal-title m-0">Call Recording Playback</h5>
          <button className="btn-close-modal" onClick={handleClose} title="Close Player">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>

        <div className="call-details-summary p-3 rounded-3 mb-4">
          <div className="row g-2">
            <div className="col-6">
              <span className="detail-label">Agent</span>
              <span className="detail-value">{call.agent}</span>
            </div>
            <div className="col-6">
              <span className="detail-label">Contact</span>
              <span className="detail-value">{call.contact_number}</span>
            </div>
            <div className="col-6">
              <span className="detail-label">Campaign</span>
              <span className="detail-value">{campaignName}</span>
            </div>
            <div className="col-6">
              <span className="detail-label">Duration</span>
              <span className="detail-value">{formatDuration(call.duration)}</span>
            </div>
          </div>
        </div>

        <audio
          ref={audioRef}
          src={call.recording_url}
          onTimeUpdate={handleTimeUpdate}
          onLoadedMetadata={handleLoadedMetadata}
          onEnded={handleAudioEnded}
          preload="metadata"
        />

        <div className="player-controls-container d-flex flex-column align-items-center">
          {/* Progress Slider */}
          <div className="progress-bar-wrapper w-100 mb-2">
            <input
              type="range"
              className="audio-seeker-range"
              min="0"
              max={duration || 100}
              value={currentTime}
              onChange={handleProgressChange}
            />
            <div className="time-indicators d-flex justify-content-between mt-1">
              <span>{formatAudioTime(currentTime)}</span>
              <span>{formatAudioTime(duration)}</span>
            </div>
          </div>

          {/* Control Buttons */}
          <div className="w-100 mt-3 px-2" style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center' }}>
            {/* Volume Controller */}
            <div className="volume-controller d-flex align-items-center gap-2" style={{ justifySelf: 'start' }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ color: '#4b5563' }}>
                {volume === 0 ? (
                  <path d="M11 5L6 9H2v6h4l5 4V5z" />
                ) : volume < 0.5 ? (
                  <>
                    <path d="M11 5L6 9H2v6h4l5 4V5z" />
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                  </>
                ) : (
                  <>
                    <path d="M11 5L6 9H2v6h4l5 4V5z" />
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                  </>
                )}
              </svg>
              <input
                type="range"
                className="volume-slider"
                min="0"
                max="1"
                step="0.05"
                value={volume}
                onChange={handleVolumeChange}
              />
            </div>

            {/* Main Play/Pause Button */}
            <button className="btn-main-play-pause btn-primary animate-glow" onClick={togglePlayPause} title={isPlaying ? "Pause" : "Play"} style={{ justifySelf: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {isPlaying ? (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <rect x="6" y="4" width="4" height="16"></rect>
                  <rect x="14" y="4" width="4" height="16"></rect>
                </svg>
              ) : (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <polygon points="5 3 19 12 5 21 5 3"></polygon>
                </svg>
              )}
            </button>

            {/* Speed & Download Buttons */}
            <div className="d-flex align-items-center gap-2" style={{ justifySelf: 'end' }}>
              <button
                type="button"
                onClick={handleCycleSpeed}
                title="Change playback speed"
                style={{
                  border: `1px solid ${playbackRate !== 1 ? '#FDBA74' : '#e2e8f0'}`,
                  backgroundColor: playbackRate !== 1 ? '#FFF3E8' : '#f8fafc',
                  color: playbackRate !== 1 ? '#EE5C06' : '#4b5563',
                  borderRadius: '8px',
                  padding: '4px 8px',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  minWidth: '44px',
                  lineHeight: 1.2
                }}
              >
                {playbackRate}x
              </button>
              <a
                href={call.recording_url}
                download={`recording-${call.id}.mp3`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-download-audio"
                title="Download recording"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                  <polyline points="7 10 12 15 17 10"></polyline>
                  <line x1="12" y1="15" x2="12" y2="3"></line>
                </svg>
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default AudioPlayerModal;
