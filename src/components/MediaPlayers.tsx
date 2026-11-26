import React from 'react';
import { Audio, AudioPlayer } from '@videojs/react/audio';
import { Video, VideoPlayer } from '@videojs/react/video';
import { AudioSkin } from '@/src/components/videojs/audio/skin';
import { VideoSkin } from '@/src/components/videojs/video/skin';
import { cn } from '@/src/lib/utils';

export interface VideoPlayerBoxProps {
  src: string;
  title?: string;
  preload?: 'none' | 'metadata' | 'auto';
  className?: string;
  mediaClassName?: string;
}

export const VideoPlayerBox: React.FC<VideoPlayerBoxProps> = ({
  src,
  title,
  preload = 'metadata',
  className,
  mediaClassName,
}) => {
  if (!src) return null;

  return (
    <div className={cn('w-full overflow-hidden rounded-lg bg-black', className)}>
      <VideoPlayer>
        <VideoSkin className="aspect-video w-full">
          <Video
            src={src}
            title={title}
            preload={preload}
            playsInline
            className={cn('h-full w-full object-contain', mediaClassName)}
          />
        </VideoSkin>
      </VideoPlayer>
    </div>
  );
};

export interface AudioPlayerBoxProps {
  src: string;
  preload?: 'none' | 'metadata' | 'auto';
  className?: string;
}

export const AudioPlayerBox: React.FC<AudioPlayerBoxProps> = ({
  src,
  preload = 'metadata',
  className,
}) => {
  if (!src) return null;

  return (
    <div className={cn('w-full min-w-0', className)}>
      <AudioPlayer>
        <AudioSkin className="w-full">
          <Audio src={src} preload={preload} />
        </AudioSkin>
      </AudioPlayer>
    </div>
  );
};
