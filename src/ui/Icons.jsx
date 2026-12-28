const base = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
}

const I = (paths) =>
  function Icon({ size = 20, ...p }) {
    return (
      <svg {...base} width={size} height={size} {...p}>
        {paths}
      </svg>
    )
  }

export const IconPhotos = I(
  <>
    <rect x="3" y="5" width="15" height="13" rx="2.5" />
    <path d="M7 20.5h11.5A2.5 2.5 0 0 0 21 18V8.5" />
    <circle cx="8.5" cy="9.5" r="1.5" />
    <path d="m3.5 16 4-4 3.5 3.5 2.5-2.5 4 4" />
  </>,
)
export const IconWorlds = I(
  <>
    <path d="M3 19h18" />
    <path d="m3 19 5.5-8 3.5 4.5 2.5-3L21 19" />
    <circle cx="16.5" cy="6.5" r="2.5" />
  </>,
)
export const IconMusic = I(
  <>
    <path d="M9 18V5.5l11-2V16" />
    <circle cx="6.5" cy="18" r="2.5" />
    <circle cx="17.5" cy="16" r="2.5" />
  </>,
)
export const IconSettings = I(
  <>
    <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
    <circle cx="15" cy="7" r="2" />
    <circle cx="9" cy="17" r="2" />
  </>,
)
export const IconFilm = I(
  <>
    <path d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15" />
  </>,
)
export const IconClose = I(<path d="M6 6l12 12M18 6 6 18" />)
export const IconPlay = I(<path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none" />)
export const IconPause = I(
  <>
    <rect x="6" y="4.5" width="4" height="15" rx="1.2" fill="currentColor" stroke="none" />
    <rect x="14" y="4.5" width="4" height="15" rx="1.2" fill="currentColor" stroke="none" />
  </>,
)
export const IconNext = I(
  <>
    <path d="M5 5v14l10-7z" fill="currentColor" stroke="none" />
    <path d="M18.5 5v14" strokeWidth="2.2" />
  </>,
)
export const IconPrev = I(
  <>
    <path d="M19 5v14L9 12z" fill="currentColor" stroke="none" />
    <path d="M5.5 5v14" strokeWidth="2.2" />
  </>,
)
export const IconShuffle = I(
  <>
    <path d="M3 7h3.5c4 0 6 10 10 10H21M3 17h3.5c1.6 0 2.8-1.6 3.9-3.6M13.6 9.6C14.7 8 15.6 7 17 7h4" />
    <path d="m18 4 3 3-3 3M18 14l3 3-3 3" />
  </>,
)
export const IconRepeat = I(
  <>
    <path d="M17 2.5 20.5 6 17 9.5" />
    <path d="M3.5 11.5V10A4 4 0 0 1 7.5 6h13" />
    <path d="M7 21.5 3.5 18 7 14.5" />
    <path d="M20.5 12.5V14a4 4 0 0 1-4 4h-13" />
  </>,
)
export const IconVolume = I(
  <>
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
    <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
  </>,
)
export const IconMute = I(
  <>
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
    <path d="m16 10 4 4M20 10l-4 4" />
  </>,
)
export const IconTrash = I(
  <>
    <path d="M4.5 7h15M10 11v6M14 11v6M6 7l1 12.5A1.5 1.5 0 0 0 8.5 21h7a1.5 1.5 0 0 0 1.5-1.5L18 7M9 7V4.5h6V7" />
  </>,
)
export const IconUpload = I(
  <>
    <path d="M12 15V4M7.5 8.5 12 4l4.5 4.5" />
    <path d="M4 15v3.5A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V15" />
  </>,
)
export const IconChevronL = I(<path d="M15 5l-7 7 7 7" />)
export const IconChevronR = I(<path d="M9 5l7 7-7 7" />)
export const IconSpark = I(
  <path d="M12 3c.6 4.2 2.8 6.4 7 7-4.2.6-6.4 2.8-7 7-.6-4.2-2.8-6.4-7-7 4.2-.6 6.4-2.8 7-7zM19 16c.25 1.6 1 2.4 2.5 2.5-1.5.25-2.25 1-2.5 2.5-.25-1.5-1-2.25-2.5-2.5 1.5-.1 2.25-.9 2.5-2.5z" />,
)
export const IconMoon = I(<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z" />)
export const IconPlus = I(<path d="M12 5v14M5 12h14" />)
export const IconExpand = I(<path d="M6 15l6-6 6 6" />)
export const IconCollapse = I(<path d="M6 9l6 6 6-6" />)
export const IconSearch = I(
  <>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m20 20-4.2-4.2" />
  </>,
)
export const IconLocation = I(
  <>
    <path d="M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.8 12 21 12 21z" />
    <circle cx="12" cy="9.5" r="2.5" />
  </>,
)
