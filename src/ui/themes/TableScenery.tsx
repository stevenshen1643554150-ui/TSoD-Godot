import { useId } from 'react'
/** Behind the seats, in screen coordinates. No game state is read by this layer. */
function Harbor() {
  const beam = useId()
  return <svg className="game-scenery signal-coast" viewBox="0 0 1600 800" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <defs>
      <linearGradient id={beam}>
        <stop stopColor="#fff4bc"/>
        <stop offset=".35" stopColor="#ffe1a6" stopOpacity=".5"/>
        <stop offset="1" stopColor="#f8d48b" stopOpacity="0"/>
      </linearGradient>
    </defs>
    <g fill="#071624">
      <path opacity=".36" d="M0 443 76 471 124 429 212 492 313 460 350 494 392 481 438 520 509 486 544 510 580 473 676 530 757 506 843 558 996 510 1038 523 1138 447 1241 483 1340 388 1468 411 1600 326V644H0Z"/>
      <path opacity=".7" d="M0 510 73 488 130 500 151 537 230 515 313 543 356 524 427 537 463 579 571 594 607 612H0ZM1600 460 1501 459 1444 510 1267 536 1179 599 1096 607 1066 625H1600Z"/>
      <path d="M0 631 147 611 234 646 310 651 350 666 423 672 447 692H0ZM1600 545 1424 596 1345 650 1179 657 1117 680 982 690 933 708H1600Z"/>
      <path d="M342 660 371 436 414 436 444 660Z M354 414H432V429H354Z M350 369 393 333 436 369Z M390 310H396V349H390Z"/>
      <path fill="#405769" d="M375 447 360 622 370 615 388 447Z"/>
      <path fill="#ffda91" d="M368 379H418V411H368Z"/>
      <path opacity=".75" d="M383 378H387V412H383ZM399 378H403V412H399Z"/>
      <path d="M286 658V593L320 570 355 593V658ZM429 643V588L473 558 517 588V661Z"/>
      <path fill="#dba85b" d="M305 602H319V621H305ZM453 595H466V611H453ZM480 595H493V611H480Z"/>
      <path d="M762 659H896L878 672H786ZM819 657V554L777 645H815ZM826 562V650H886Z"/>
    </g>
    <path className="signal-beam" d="M392 390 1500 244V507L392 401Z" fill={'url(#'+beam+')'} opacity=".24"/>
    <g stroke="#86c7dc" strokeLinecap="round">
      {Array.from({length:80},(_,i)=><path key={i} opacity={.07+i%4*.035} d={'M'+(i*379%1560)+' '+(689+i*83%109)+'h'+(12+i*37%100)}/>)}
    </g>
    <g stroke="#fdd086" strokeWidth="2" opacity=".55">
      {Array.from({length:19},(_,i)=><path key={i} d={'M'+(372+i*79%40)+' '+(697+i*5)+'h'+(6+i*37%27)}/>)}
    </g>
  </svg>
}

export function TableScenery({game}:{game:'court'|'bluff'|'symbols'|'harbor'}) {
  if (game === 'harbor') return <Harbor/>
  const seats = game === 'court' ? 12 : 4
  return <svg className="game-scenery engraved-table" data-design={game} viewBox="-320 -320 640 640" fill="none"
    stroke="currentColor" strokeWidth="1.25" aria-hidden="true">
    {[310,305,282,275,244,238,176,168,100,96].map(r=><circle key={r} r={r}/>)}
    <circle r="292" strokeWidth="8" strokeDasharray="1 9.193"/>
    <circle r="186" strokeWidth="4" strokeDasharray="2 6.116"/>
    {Array.from({length:seats},(_,i)=><g key={i} transform={'rotate('+i*360/seats+')'}>
      <path d="M-70 -264Q-34 -262 -16 -254L0 -272 16 -254Q34 -262 70 -264M-9 -258 0 -248 9 -258 0 -268Z"/>
      {game==='court'?<>
        <path d="M-29 -228L0 -235 29 -228 24 -202Q19 -192 0 -190Q-19 -192 -24 -202Z"/>
        <path d="M-14 -218 -6 -213 0 -224 6 -213 14 -218 10 -205H-10ZM-10 -201H10"/>
        <path d="M0 -165Q-22 -140 0 -110Q22 -140 0 -165Z M0 -150V-82"/>
      </>:game==='bluff'?<>
        <path d="M0 -233Q-9 -220 -21 -211C-38 -194 -9 -180 -2 -201L-7 -186H7L2 -201C9 -180 38 -194 21 -211Q9 -220 0 -233Z"/>
        <path d="M0 -171 170 0 0 171 -170 0Z M-18 -143 0 -125 18 -143 0 -161Z"/>
      </>:<>
        <path d="M-140 -144V-159H-159V-140H-140ZM-105 -171H-173V-105M-95 -134H-134V-95M-118 -118H-95V-95H-118Z"/>
        <path d="M0 -236 24 -213 0 -190 -24 -213Z M0 -223 10 -213 0 -203 -10 -213Z"/>
      </>}
    </g>)}
    <path d="M0 -83 83 0 0 83 -83 0Z M0 -67 67 0 0 67 -67 0Z M0 -56Q4 -4 56 0Q4 4 0 56Q-4 4 -56 0Q-4 -4 0 -56Z"/>
  </svg>
}
