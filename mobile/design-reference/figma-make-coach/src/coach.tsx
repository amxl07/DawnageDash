type CoachCertificate = {name:string; issuer:string; year:number; id:string; checked?:string; image?:string}
type Coach = {name:string; role:string; checked:boolean; photo?:string; whatsapp?:string; certificates:CoachCertificate[]; achievements:{year:number;text:string}[]}
const demoCoach:Coach = {
  name:'Riya Menon',role:'Strength & nutrition coach',checked:true,
  certificates:[
    {name:'Certified Personal Trainer',issuer:'American Council on Exercise',year:2019,id:'CPT-2019-0412',checked:'12 Nov 2026'},
    {name:'Sports Nutrition Coach',issuer:'Precision Nutrition',year:2021,id:'SNC-2021-0186',checked:'12 Nov 2026'},
    {name:'Strength & Conditioning Specialist',issuer:'National Strength and Conditioning Association',year:2022,id:'SCS-2022-0321',checked:'12 Nov 2026'},
    {name:'First Aid & CPR',issuer:'Indian Red Cross Society',year:2025,id:'CPR-2025-0214',checked:'12 Nov 2026'},
  ],
  achievements:[
    {year:2024,text:'Coached 100+ clients to their goals'},
    {year:2022,text:'State powerlifting championship, silver'},
    {year:2020,text:'Started coaching full-time'},
  ],
}
const CoachContext=createContext<{coach:Coach|null;open:(source:HTMLElement)=>void}>({coach:null,open:()=>{}})
const coachMuted='text-[var(--muted)]'

function CoachMark({ kind,size=18 }:{kind:'seal'|'chat'|'copy'|'change';size?:number}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {kind==='seal'?<><path d="m12 2.8 2.6 2 3.3.2 1 3.2 2.6 2-1 3.2 0 3.3-3.1 1.1-2 2.7-3.3-.9-3.3.9-2-2.7-3.1-1.1v-3.3l-1-3.2 2.6-2 1-3.2 3.3-.2z"/><path d="m8.5 11.8 2.4 2.4 4.7-4.8"/></>:kind==='chat'?<path d="M21 11.6a8.6 8.6 0 0 1-8.7 8.6H4l1.3-3.6a8.3 8.3 0 0 1-1.7-5C3.6 7 7.5 3.2 12.3 3.2s8.7 3.8 8.7 8.4Z"/>:kind==='copy'?<><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></>:<path d="M3 19h5v-5h5V9h5V4m-4 0h4v4"/>}
  </svg>
}

function CoachPortrait({ coach, className='', avatar=false }:{coach:Coach|null;className?:string;avatar?:boolean}) {
  const id=useId()
  const [failed,setFailed]=useState(false)
  if(!coach)return <span className={`grid place-items-center bg-[var(--sunken)] ${coachMuted} ${className}`}><Icon name="user" size={20}/></span>
  if(coach.photo&&!failed)return <img className={`object-cover ${className}`} src={coach.photo} alt={avatar?'':`Coach photo of ${coach.name}`} onError={()=>setFailed(true)}/>
  return <svg className={className} viewBox={avatar?'56 30 203 203':'0 0 320 400'} preserveAspectRatio="xMidYMid slice" role={avatar?undefined:'img'} aria-hidden={avatar||undefined} aria-label={avatar?undefined:`Coach photo slot: monochrome illustration of ${coach.name}`}>
    <defs>
      <linearGradient id={`${id}wall`} x2="1" y2="1"><stop stopColor="#d4d1ca"/><stop offset="1" stopColor="#868580"/></linearGradient>
      <linearGradient id={`${id}skin`} x2="1" y2=".7"><stop stopColor="#b9b1a5"/><stop offset=".54" stopColor="#9c958a"/><stop offset="1" stopColor="#736f66"/></linearGradient>
      <linearGradient id={`${id}shirt`} x2=".9" y2="1"><stop stopColor="#565653"/><stop offset="1" stopColor="#1a1a19"/></linearGradient>
      <linearGradient id={`${id}hair`} x2="1" y2="1"><stop stopColor="#3c3b37"/><stop offset="1" stopColor="#181817"/></linearGradient>
    </defs>
    <path fill={`url(#${id}wall)`} d="M0 0h320v400H0z"/>
    <path d="M0 0h112L0 342z" fill="#f8f6ef" opacity=".26"/><path d="M256 0h64v400h-26z" fill="#2a2a28" opacity=".08"/>
    <circle cx="207" cy="128" r="42" fill="#383733"/>
    <path d="M94 166C72 128 92 64 123 44c33-20 77-12 99 13 25 28 29 76 10 117l-15 66H105z" fill={`url(#${id}hair)`}/>
    <path d="M139 196h52l5 38c3 17 23 24 50 33l-42 64h-88l-32-64c28-9 46-17 49-31z" fill={`url(#${id}skin)`}/>
    <path d="M132 220c16 18 43 25 62 3l-3-27h-52z" fill="#625e57" opacity=".48"/>
    <path d="M0 400v-44c6-48 30-69 64-81l65-27c6 16 19 26 35 27 17 0 31-10 40-26l58 25c37 15 51 36 58 77v49z" fill={`url(#${id}shirt)`}/>
    <path d="M121 252c10 22 25 32 43 32 19 0 35-13 46-32M55 289c-8 33-10 76-9 111m228-112c11 36 12 81 11 112" fill="none" stroke="#817f79" strokeOpacity=".45" strokeWidth="2"/>
    <path d="M106 135c-13-13-18-2-15 10 1 11 9 23 19 24m107-33c13-11 19-3 15 12-2 11-9 21-18 23" fill="#939085" stroke="#6d695f" strokeWidth="1.4"/>
    <path d="M105 104c7-34 35-53 60-50 35 0 56 29 57 67v29c-3 40-17 62-43 73-12 5-24 3-36-4-24-13-36-33-40-65z" fill={`url(#${id}skin)`}/>
    <path d="M103 146c-7-11-12-35-8-55 6-37 33-55 62-57 33-3 61 15 69 44 5 18 5 42-5 67-2-12-2-22-3-32-7-26-20-42-39-51-17 24-44 35-68 44-4 14-5 26-8 40z" fill={`url(#${id}hair)`}/>
    <path d="M102 92c10-27 35-44 67-46m-58 49c27-11 42-21 58-36m21-8c16 10 28 27 31 48" fill="none" stroke="#a8a398" strokeOpacity=".36" strokeWidth="1.4" strokeLinecap="round"/>
    <path d="M119 126c8-5 18-6 27-2m34 0c9-4 20-3 27 3" fill="none" stroke="#35332f" strokeWidth="3" strokeLinecap="round"/>
    <path d="M120 140c8-6 16-6 24 0-7 5-16 6-24 0Zm62 0c8-6 17-6 24 0-7 6-16 5-24 0Z" fill="#e0d9cd" stroke="#4c4841" strokeWidth="1.4"/><circle cx="132" cy="139" r="4" fill="#282724"/><circle cx="194" cy="139" r="4" fill="#282724"/><circle cx="133" cy="138" r="1" fill="#eeeae0"/><circle cx="195" cy="138" r="1" fill="#eeeae0"/>
    <path d="M160 140c0 10-3 19-6 24-2 4 5 7 12 5m-13 10c6-3 15-2 22 0" fill="none" stroke="#57524a" strokeOpacity=".7" strokeWidth="1.5" strokeLinecap="round"/>
    <path d="M145 186c10 4 24 5 39-2-6 8-12 12-21 12-7 0-13-4-18-10Z" fill="#655c55"/><path d="M145 186c13 4 24 3 39-2" fill="none" stroke="#48423d" strokeWidth="1.5" strokeLinecap="round"/>
    <circle cx="102" cy="165" r="3" fill="#e1dbce"/><circle cx="224" cy="165" r="3" fill="#e1dbce"/>
  </svg>
}

function CoachLink({children,className='',label}:{children:ReactNode;className?:string;label?:string}) {
  const {coach,open}=useContext(CoachContext)
  if(!coach)return <span className={className}>{children}</span>
  return <button type="button" className={`coach-trigger ${className}`} aria-label={label??(typeof children==='string'&&children!=='R'?`${children} — open coach profile`:`Open ${coach.name}’s coach profile`)} aria-haspopup="dialog" onClick={event=>open(event.currentTarget)}>{children}</button>
}

function HomeCoach() {
  const {coach}=useContext(CoachContext)
  return <div className="mx-auto -mt-2 mb-4 flex justify-center">
    <CoachLink label={coach?`Your coach, ${coach.name}`:undefined} className="flex min-h-11 max-w-full items-center gap-2 rounded-full px-1.5 text-left">
      <span data-coach-origin><CoachPortrait coach={coach} avatar className="size-8 shrink-0 rounded-full"/></span>
      {coach?<><span className={`text-sm ${coachMuted}`}>Your coach</span><strong className="text-sm font-semibold">{coach.name}</strong><span className={coachMuted}><Icon name="arrow" size={13}/></span></>:<span className={`text-sm ${coachMuted}`}>Your coach will be assigned soon</span>}
    </CoachLink>
  </div>
}

function CoachDialog({ children,label,onClose,viewer=false,full=false,drag=0,dragging=false }:{children:ReactNode;label:string;onClose:()=>void;viewer?:boolean;full?:boolean;drag?:number;dragging?:boolean}) {
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const node=dialog.current
    const previous=document.activeElement
    node?.showModal()
    node?.querySelector<HTMLElement>('[data-coach-close]')?.focus({preventScroll:true})
    return ()=>{node?.close();if(previous instanceof HTMLElement&&previous.isConnected)previous.focus({preventScroll:true})}
  },[])
  return <dialog ref={dialog} aria-label={label} className={`coach-dialog ${full?'is-full':''} ${viewer?'is-viewer':''} ${dragging?'is-dragging':''}`} style={{'--coach-drag':`${drag}px`} as CSSProperties}
    onCancel={event=>{event.preventDefault();onClose()}}
    onClick={event=>{if(event.target===event.currentTarget){const rect=event.currentTarget.getBoundingClientRect();if(event.clientY<rect.top||event.clientX<rect.left||event.clientX>rect.right)onClose()}}}>
    {children}
  </dialog>
}

function CoachCertificateView({ certificate,onClose }:{certificate:CoachCertificate;onClose:()=>void}) {
  const [message,setMessage]=useState('')
  const [failed,setFailed]=useState(false)
  const value=useRef<HTMLInputElement>(null)
  async function copy() {
    try {await navigator.clipboard.writeText(certificate.id);setMessage('Credential ID copied.')}
    catch {value.current?.focus();value.current?.select();setMessage('Credential ID selected. Copy it using your device.')}
  }
  return <CoachDialog viewer label="Certificate viewer" onClose={onClose}>
    <div className="max-h-full overflow-auto px-5 pt-2 pb-[calc(24px+env(safe-area-inset-bottom))]">
      <div className="grabber"/><div className="mb-3 flex items-center justify-between gap-2"><span className="coach-kicker">Certificate viewer</span><button data-coach-close className="coach-trigger icon-button pale" onClick={onClose} aria-label="Close certificate"><Icon name="close" size={19}/></button></div>
      <div className="grid aspect-[1.36] place-items-center overflow-hidden rounded-[24px] bg-[var(--sunken)] p-4 shadow-[var(--inset)]">
        {certificate.image&&!failed?<img src={certificate.image} alt={`${certificate.name} certificate`} className="size-full min-h-0 object-contain" onError={()=>setFailed(true)}/>:<div role="img" aria-label="Certificate image slot" className="grid size-full place-content-center justify-items-center gap-2 rounded-[12px] border border-[#c4bfb5] bg-[#f4f1eb] p-3 text-center text-[#35332e] shadow-[inset_0_0_0_5px_#f4f1eb,inset_0_0_0_6px_#d4cfc5]"><CoachMark kind="seal" size={27}/><span className="text-xs font-semibold tracking-[.14em] uppercase">Certificate image</span><span className="max-w-[220px] font-serif text-lg leading-tight">{certificate.name}</span><span className="text-xs">Sample · {certificate.year}</span></div>}
      </div>
      <h2 className="mt-5 text-xl leading-snug font-semibold tracking-tight">{certificate.name}</h2>
      <p className={`mt-1 text-sm ${coachMuted}`}>{certificate.issuer} · {certificate.year}</p>
      <div className="mt-4 flex items-center justify-between gap-2 rounded-[20px] bg-[var(--raised)] py-2 pr-2 pl-3.5 shadow-[var(--shadow)]"><div className="min-w-0 flex-1"><label className={`block text-sm ${coachMuted}`} htmlFor="coach-credential-id">Credential ID</label><input ref={value} id="coach-credential-id" className="coach-trigger w-full rounded-md bg-transparent text-base font-semibold" value={certificate.id} readOnly/></div><button className="coach-trigger grid size-11 shrink-0 place-items-center rounded-full bg-[var(--sunken)]" onClick={copy} aria-label="Copy credential ID"><CoachMark kind="copy"/></button></div>
      <p role="status" className={`text-sm ${coachMuted}`}>{message}</p>
      {certificate.checked&&<p className={`mt-4 flex items-center gap-2 text-sm ${coachMuted}`}><span className="coach-seal"><CoachMark kind="seal"/></span>Checked by Dawnage on {certificate.checked}</p>}
      <p className={`mt-2 text-sm ${coachMuted}`}>Sample credential details for this preview.</p>
    </div>
  </CoachDialog>
}

function CoachSection({ title,children,order }:{title:string;children:ReactNode;order:number}) {
  return <section className="coach-reveal min-w-0" style={{'--coach-order':order} as CSSProperties}><h2 className="coach-kicker mb-2.5">{title}</h2>{children}</section>
}

function CoachProfile({ coach,fromAvatar,animate,onClose }:{coach:Coach;fromAvatar:boolean;animate:boolean;onClose:()=>void}) {
  const [full,setFull]=useState(false)
  const [drag,setDrag]=useState(0)
  const [dragging,setDragging]=useState(false)
  const [about,setAbout]=useState(false)
  const [certificate,setCertificate]=useState<CoachCertificate|null>(null)
  const [contact,setContact]=useState(false)
  const pointer=useRef<{id:number;y:number}|null>(null)
  const resetDrag=()=>{pointer.current=null;setDragging(false);setDrag(0)}
  const startDrag=(event:PointerEvent<HTMLButtonElement>)=>{
    if(!event.isPrimary||event.button!==0)return
    pointer.current={id:event.pointerId,y:event.clientY}
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const moveDrag=(event:PointerEvent<HTMLButtonElement>)=>{
    if(pointer.current?.id!==event.pointerId)return
    const offset=event.clientY-pointer.current.y
    if(Math.abs(offset)>4)setDragging(true)
    setDrag(Math.max(full?0:-90,offset))
  }
  const endDrag=(event:PointerEvent<HTMLButtonElement>)=>{
    if(pointer.current?.id!==event.pointerId)return
    const offset=event.clientY-pointer.current.y
    resetDrag()
    if(Math.abs(offset)<=6){setFull(value=>!value);return}
    if(offset>98)onClose()
    else if(offset< -34)setFull(true)
    else if(full&&offset>35)setFull(false)
  }
  return <>
    <CoachDialog label={`${coach.name}, coach profile`} full={full} drag={drag} dragging={dragging} onClose={onClose}>
      <div className={`coach-scroll h-full overflow-y-auto px-[18px] pb-[calc(28px+env(safe-area-inset-bottom))] ${animate?'coach-first-open':''}`}>
        <header className="sticky top-0 z-10 flex min-h-[57px] items-center justify-between bg-[var(--canvas)] pt-2">
          <span className="coach-kicker">Your coach</span>
          <button type="button" aria-label={full?'Restore sheet height':'Expand sheet to full screen'} aria-expanded={full} className="coach-trigger absolute left-1/2 grid h-11 w-[84px] -translate-x-1/2 touch-none place-items-center rounded-full" onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={resetDrag} onClick={event=>{if(event.detail===0)setFull(value=>!value)}}><span className="h-1 w-8 rounded-full bg-[var(--muted)]" aria-hidden/></button>
          <button data-coach-close className="coach-trigger icon-button pale" onClick={onClose} aria-label="Close coach profile"><Icon name="close" size={19}/></button>
        </header>
        <div className="relative isolate aspect-[4/5] overflow-hidden rounded-[28px] bg-[#77736e]">
          <div className="coach-portrait-scale absolute inset-0" style={{'--portrait-scale':1-Math.min(Math.max(drag,0)/1700,.06)} as CSSProperties}><CoachPortrait coach={coach} className={`size-full ${fromAvatar?'coach-avatar-arrival':''}`}/></div>
          <div className="absolute inset-x-0 bottom-0 h-[47%] bg-gradient-to-t from-black/95 via-black/70 to-transparent"/>
          <div className="absolute inset-x-0 bottom-0 px-5 pb-5 text-white"><h1 className="text-[28px] leading-tight font-semibold tracking-[-.045em]">{coach.name}</h1><p className="mt-1 text-sm">{coach.role}</p></div>
        </div>
        {coach.checked&&<p className={`coach-reveal mt-3 flex min-h-6 items-center gap-2 px-0.5 text-sm ${coachMuted}`} style={{'--coach-order':0} as CSSProperties}><span className="coach-seal"><CoachMark kind="seal"/></span>Credentials checked by Dawnage</p>}
        <div className="mt-5 grid gap-6">
          <dl className="coach-reveal grid grid-cols-3 gap-1.5" style={{'--coach-order':1} as CSSProperties}>
            {[[<>6 yrs</>,'coaching','6 yrs coaching'],[<>140+</>,'clients','140+ clients'],[<>~4 hrs</>,'Replies in','Replies in ~4 hrs']].map(([value,caption,label])=><div key={String(caption)} aria-label={String(label)} className="flex min-h-[72px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-[18px] bg-[var(--sunken)] px-0.5 py-2 text-center shadow-[var(--inset)]"><dt className={`text-sm ${coachMuted}`}>{caption}</dt><dd className="text-base font-semibold tracking-tight">{value}</dd></div>)}
          </dl>
          <CoachSection title="Specialties" order={2}><ul className="flex flex-wrap gap-1.5">{['Fat loss','Strength','Women’s training','Running base'].map(item=><li className="rounded-full bg-[var(--sunken)] px-3 py-1.5 text-sm" key={item}>{item}</li>)}</ul></CoachSection>
          <CoachSection title="About" order={3}><div className={`coach-about ${about?'is-expanded':''}`} id="coach-about"><p className="text-base leading-6">I help busy professionals get strong and lean without giving up the food they love. Simple plans, steady progress, honest feedback.</p></div><button type="button" aria-expanded={about} aria-controls="coach-about" className="coach-trigger min-h-11 rounded-lg pr-2 text-sm font-semibold text-[var(--brand-ink)]" onClick={()=>setAbout(value=>!value)}>{about?'Read less':'Read more'}</button></CoachSection>
          <CoachSection title="How I coach" order={4}><Card className="divide-y divide-[var(--line)] px-3.5">{(['Plans built around your week','Your weekly check-in reviewed every week','Small changes that stick'] as const).map((text,i)=><div className="flex min-h-[52px] items-center gap-2.5 py-2 text-sm" key={text}><span className={`shrink-0 ${coachMuted}`}>{i===2?<CoachMark kind="change"/>:<Icon name={i===0?'calendar':'clipboard'} size={18}/>}</span>{text}</div>)}</Card></CoachSection>
          {coach.certificates.length>0&&<CoachSection title="Certifications" order={5}><Card className="divide-y divide-[var(--line)] px-3.5">{coach.certificates.map(item=><button key={item.id} className="coach-trigger coach-press flex min-h-[64px] w-full items-center gap-2.5 rounded-xl py-2 text-left" aria-haspopup="dialog" onClick={()=>setCertificate(item)}><span className="coach-seal"><CoachMark kind="seal"/></span><span className="min-w-0 flex-1"><strong className="block text-sm font-semibold">{item.name}</strong><span className={`block text-sm ${coachMuted}`}>{item.issuer} · {item.year}</span></span><span className={`shrink-0 ${coachMuted}`}><Icon name="arrow" size={15}/></span></button>)}</Card></CoachSection>}
          {coach.achievements.length>0&&<CoachSection title="Achievements" order={6}><ol className="relative ml-1.5 border-l border-[var(--line)]">{coach.achievements.map(item=><li key={item.year} className="relative grid grid-cols-[49px_1fr] gap-2 py-2 pl-4 text-sm"><i className="absolute top-[17px] -left-[3.5px] size-1.5 rounded-full bg-[var(--muted)]" aria-hidden/><span className={coachMuted}>{item.year}</span><span>{item.text}</span></li>)}</ol></CoachSection>}
          <div className="coach-reveal grid gap-4 rounded-[24px] bg-[var(--raised)] p-4 shadow-[var(--shadow)]" style={{'--coach-order':7} as CSSProperties}>
            <div><h2 className="coach-kicker mb-1">Languages</h2><p className="text-sm">English · Hindi · Kannada</p></div>
            <div><h2 className="coach-kicker mb-1">Availability</h2><p className="text-sm">Mon–Sat, 8 am–8 pm</p></div>
          </div>
          <footer className="grid gap-2.5 text-center">
            {coach.whatsapp?<a className="coach-trigger coach-message" href={`https://wa.me/${coach.whatsapp}`} target="_blank" rel="noreferrer"><CoachMark kind="chat" size={20}/>Message on WhatsApp</a>:<button className="coach-trigger coach-message" onClick={()=>setContact(value=>!value)} aria-expanded={contact}><CoachMark kind="chat" size={20}/>Message on WhatsApp</button>}
            {contact&&<p role="status" className={`text-sm ${coachMuted}`}>WhatsApp contact isn’t available in this preview.</p>}
            <p className={`text-sm ${coachMuted}`}>Coaching with Dawnage since March 2026</p>
          </footer>
        </div>
      </div>
    </CoachDialog>
    {certificate&&<CoachCertificateView key={certificate.id} certificate={certificate} onClose={()=>setCertificate(null)}/>}
  </>
}
