import { ExternalLink, Play } from 'lucide-react'
import { useState } from 'react'
import type { Anime } from '../ranking/model'
import { Modal } from '../ui'

export function trailerFor({ trailer }: Anime) {
  if (!trailer || !/^[\w-]+$/.test(trailer.id)) return
  const { site, id } = trailer
  switch (site.toLowerCase()) {
    case 'youtube':
      return {
        site: 'YouTube',
        link: 'https://www.youtube.com/watch?v=' + id,
        src: 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1',
      }
    case 'dailymotion':
      return {
        site: 'Dailymotion',
        link: 'https://www.dailymotion.com/video/' + id,
        src: 'https://www.dailymotion.com/embed/video/' + id + '?autoplay=1',
      }
  }
}

export function Trailer({ anime, small = false }: { anime: Anime; small?: boolean }) {
  const [open, setOpen] = useState(false)
  const video = trailerFor(anime)
  if (!video) return null
  return (
    <>
      <button
        className={small ? 'play' : 'link'}
        onClick={() => setOpen(true)}
        aria-label="Watch trailer"
        title="Watch trailer"
      >
        <Play fill="currentColor" />
        {!small && 'Trailer'}
      </button>
      {open && (
        <Modal title="Trailer" close={() => setOpen(false)} className="trailer">
          <iframe
            src={video.src}
            title={'Trailer for ' + anime.title}
            allow="autoplay; encrypted-media; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
          <a href={video.link} rel="noreferrer" target="_blank" className="link mt-4">
            Watch on {video.site} <ExternalLink />
          </a>
        </Modal>
      )}
    </>
  )
}
