import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';
import ProfilePhotoControl, { initials, useOwnPhoto } from './ProfilePhotoControl';

/** The round picture in a sidebar, for accounts without a profile page: click to change it. */
export default function ProfilePhotoButton() {
  const { src, onError, name } = useOwnPhoto();
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" title="Change profile photo" aria-label="Change profile photo"
          className="w-10 h-10 rounded-full overflow-hidden bg-gradient-to-br from-primary/80 to-secondary/80 flex items-center justify-center flex-shrink-0 border-2 border-white/10 hover:border-white/60">
          {src
            ? <img src={src} alt="" onError={onError} className="w-full h-full object-cover" />
            : <span className="text-white font-bold text-xs">{initials(name)}</span>}
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-xs z-[200]">
        <DialogHeader>
          <DialogTitle>Profile photo</DialogTitle>
        </DialogHeader>
        <ProfilePhotoControl />
      </DialogContent>
    </Dialog>
  );
}
