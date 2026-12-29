// The parts about meals of the owner's prototype (App.tsx). It doesn't run by itself: Card, Icon, CoachLink and SectionTitle are in ../../figma-make/ and ../../figma-make-coach/.
const mealPlan = [
  { name:'Breakfast', time:'Morning', food:'Eggs on toast with milk', kcal:404, protein:25, items:['Eggs','Toast','Milk'] },
  { name:'Mid-morning snack', time:'Mid-morning', food:'Banana and almonds', kcal:175, protein:4, items:['Banana','Almonds'] },
  { name:'Lunch', time:'Midday', food:'Dal, rice and curd', kcal:539, protein:24, items:['Dal','Rice','Curd'] },
  { name:'Evening snack', time:'Evening', food:'Whey and an apple', kcal:200, protein:23, items:['Whey','Apple'] },
  { name:'Dinner', time:'Night', food:'Roti, egg whites and vegetables', kcal:308, protein:21, items:['Roti','Egg whites','Vegetables'] },
]
const planKcal = mealPlan.reduce((total,meal)=>total+meal.kcal,0)
const planProtein = mealPlan.reduce((total,meal)=>total+meal.protein,0)
const lunchPhoto = '/meal-lunch.webp'
const breakfastPhoto = '/meal-breakfast.webp'
const mealDays = Array.from({length:7},(_,index)=>{
  const date = new Date()
  date.setDate(date.getDate()+index-5)
  return date
})
const todayIndex = 5
type MealFood = {name:string; unit:string; grams:number; kcal:number; protein:number; portion:number; check?:boolean}
const scanFoods: MealFood[] = [
  {name:'Rice, cooked', unit:'katori', grams:150, kcal:195, protein:4, portion:1},
  {name:'Masoor dal', unit:'katori', grams:150, kcal:237, protein:13, portion:1},
  {name:'Curd', unit:'katori', grams:100, kcal:60, protein:4, portion:.5, check:true},
  {name:'Mixed veg sabzi', unit:'katori', grams:150, kcal:136, protein:4, portion:.5, check:true},
]
const foodCatalog: MealFood[] = [...scanFoods,
  {name:'Chai with sugar',unit:'cup',grams:150,kcal:100,protein:3,portion:1},
  {name:'Marie biscuit',unit:'biscuit',grams:7,kcal:30,protein:.5,portion:2},
  {name:'Banana',unit:'piece',grams:118,kcal:105,protein:1,portion:1},
  {name:'Apple',unit:'piece',grams:182,kcal:95,protein:.5,portion:1},
  {name:'Roti',unit:'piece',grams:40,kcal:110,protein:3,portion:1},
  {name:'Boiled egg',unit:'egg',grams:50,kcal:78,protein:6,portion:1},
  {name:'Whey protein',unit:'scoop',grams:30,kcal:120,protein:23,portion:1},
]
type MealLog = {kind:'plan'|'else'|'skip'; kcal:number; protein:number; time:string; onPlan:boolean; photo?:string; foods?:MealFood[]; oil?:number; note?:string; liked?:boolean; coach?:string; replies?:string[]}
type MealLogs = Record<number, Record<number, MealLog>>
const plannedLog = (index:number,time:string):MealLog => ({kind:'plan',kcal:mealPlan[index].kcal,protein:mealPlan[index].protein,time,onPlan:true})
const seedMealLogs: MealLogs = {
  1:Object.fromEntries(mealPlan.map((_,i)=>[i,plannedLog(i,['8:10 am','10:30 am','1:05 pm','4:25 pm','7:40 pm'][i])])),
  3:Object.fromEntries(mealPlan.map((_,i)=>[i,plannedLog(i,['8:05 am','10:40 am','1:10 pm','4:15 pm','7:30 pm'][i])])),
  5:{
    0:{...plannedLog(0,'8:10 am'),photo:breakfastPhoto,liked:true},
    1:{kind:'else',kcal:160,protein:4,time:'10:40 am',onPlan:false,note:'Chai with sugar, 2 Marie biscuits',foods:foodCatalog.slice(4,6)},
  },
}
const fmtMeal = (value:number)=>value.toLocaleString('en-US')
const mealMuted = 'text-[var(--muted)]'
const mealCTA = 'flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#B9472A] px-4 text-sm font-semibold text-white transition-transform active:scale-[.97] motion-reduce:transition-none'
const mealWell = 'rounded-2xl bg-[var(--sunken)] shadow-[var(--inset)]'
const mealSuccess = 'bg-[#E5F2E9] text-[#1B6B40]'
const mealWarning = 'bg-[#F6EAD0] text-[#805500]'
const portionLabel = (food:MealFood) => `${String(food.portion).replace(/^0\.5$/,'½').replace(/\.5$/,'½')} ${food.unit}${food.portion>1?'s':''}`
const mealClock = '1:15 pm'

function MealImage({ src, alt, className='' }:{src:string;alt:string;className?:string}) {
  const [failed,setFailed]=useState(false)
  return failed?<div role="img" aria-label={`${alt} unavailable`} className={`grid place-items-center bg-[#343331] text-white ${className}`}><Icon name="food" size={22}/></div>:<img onError={()=>setFailed(true)} className={`object-cover ${className}`} src={src} alt={alt}/>
}

function MealRoll({ value }:{value:ReactNode}) {
  return <span key={String(value)} className="inline-block animate-[meal-roll_.3s_ease-out_both] motion-reduce:animate-[meal-fade_.15s_ease_both]">{value}</span>
}

function MealBadge({ children, good=false, warn=false }:{children:ReactNode;good?:boolean;warn?:boolean}) {
  return <span className={`inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${good?mealSuccess:warn?mealWarning:'bg-[var(--sunken)] '+mealMuted}`}>{children}</span>
}

function MealTick() {
  return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden><path d="m5 12 4 4L19 6" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" pathLength="1" strokeDasharray="1" className="animate-[meal-tick_.3s_ease-out_both] motion-reduce:animate-none"/></svg>
}

function MealSummary({ logs }:{logs:Record<number,MealLog>}) {
  const entries=Object.values(logs)
  const onPlan=entries.filter(log=>log.onPlan).length
  const totals=[['kcal',entries.reduce((sum,log)=>sum+log.kcal,0),planKcal,'#B9472A'],['g protein',entries.reduce((sum,log)=>sum+log.protein,0),planProtein,'#1B6B40']] as const
  return <Card className="px-3.5 py-2.5">
    <div className="flex items-center gap-3.5">
      <div className="relative grid size-[71px] shrink-0 place-items-center">
        <svg viewBox="0 0 86 86" className="absolute inset-0 size-full -rotate-90" fill="none" aria-hidden>
          <circle cx="43" cy="43" r="38" stroke="var(--sunken)" strokeWidth="6"/>
          <circle cx="43" cy="43" r="38" stroke="#1B6B40" strokeWidth="6" strokeLinecap="round" pathLength="100" strokeDasharray="100" strokeDashoffset={100-onPlan*20} className="transition-[stroke-dashoffset] duration-500 ease-out motion-reduce:transition-none"/>
        </svg>
        <div className="text-center leading-tight"><span className="block text-base font-semibold"><MealRoll value={onPlan}/> <span className={mealMuted}>of 5</span></span><span className={`text-xs font-semibold ${mealMuted}`}>On plan</span></div>
      </div>
      <div className="grid min-w-0 flex-1 gap-2.5">
        {totals.map(([unit,value,max,color])=><div key={unit}><p className="mb-1 text-sm leading-tight"><strong className="font-semibold"><MealRoll value={fmtMeal(value)}/></strong> <span className={mealMuted}>of {fmtMeal(max)} {unit}</span></p><div className="h-1.5 overflow-hidden rounded-full bg-[var(--sunken)]"><div className="h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none" style={{background:color,width:`${Math.min(100,value/max*100)}%`}}/></div></div>)}
      </div>
    </div>
    <p className={`mt-1.5 flex items-center gap-2 border-t border-[var(--line)] pt-1.5 text-sm ${mealMuted}`}><Icon name={onPlan===5?'check':'eye'} size={16}/>{onPlan===5?'Every meal on plan today':'Your coach sees your meals.'}</p>
  </Card>
}

function MealCard({ index, log, now, disabled, onLog, onSnap, onOpen }:{index:number;log?:MealLog;now:boolean;disabled:boolean;onLog:(skip:boolean)=>void;onSnap:()=>void;onOpen:()=>void}) {
  const meal=mealPlan[index]
  const loggedBody=log&&<div className="mt-1.5 flex items-center gap-2.5 border-t border-[var(--line)] pt-1.5">
    {log.photo&&<MealImage src={log.photo} alt={`${meal.name} photo`} className="size-10 shrink-0 rounded-xl"/>}
    <div className="min-w-0 flex-1">
      {log.kind==='plan'?<div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--meal-good)]"><MealTick/>As planned</div>:log.kind==='skip'?<span className={`text-sm ${mealMuted}`}>Skipped</span>:<><div className="flex flex-wrap items-center gap-1.5"><span className="text-sm font-semibold">Something else</span><MealBadge good={log.onPlan} warn={!log.onPlan}><i className="size-1.5 rounded-full bg-current"/>{log.onPlan?'On plan':'Off plan'}</MealBadge><span className={`text-xs font-semibold ${mealMuted}`}>Estimate</span></div><p className="mt-0.5 text-sm leading-tight">{log.note?`${log.note} · `:''}~{log.kcal} kcal</p></>}
    </div><Icon name="arrow" size={15}/>
  </div>
  const header=<><div className="flex items-center justify-between gap-2"><span className={`text-xs font-semibold tracking-wide uppercase ${now?'text-[var(--brand-ink)]':mealMuted}`}>{now?<><i className="mr-1.5 inline-block size-1.5 rounded-full bg-[var(--brand)] align-middle"/>Now <span className={mealMuted}>· {meal.time}</span></>:meal.time}</span>{!log&&!now&&!disabled&&<MealBadge>Later</MealBadge>}</div><div className="mt-1 flex items-center justify-between gap-2"><h3 className="text-base leading-tight font-semibold">{meal.name}</h3><span className={`shrink-0 text-sm ${mealMuted}`}>{meal.kcal} kcal</span></div><p className={`mt-0.5 truncate text-sm ${mealMuted}`} title={meal.food}>{meal.food}</p></>
  const [expanded,setExpanded]=useState(false)
  const actions=<div className="mt-2 grid grid-cols-3 gap-1.5">
    {([{label:'Ate as planned',icon:'check',action:()=>onLog(false)},{label:'Snap it',icon:'camera',action:onSnap},{label:'Skipped',icon:'minus',action:()=>onLog(true)}] as const).map(({label,icon,action})=><button key={label} onClick={action} className={`flex min-h-14 flex-col items-center justify-center gap-1 rounded-[15px] px-0.5 py-1.5 text-center text-xs leading-tight font-semibold transition-transform active:scale-[.97] motion-reduce:transition-none ${icon==='camera'?'bg-[#B9472A] text-white':mealWell}`}><Icon name={icon} size={17}/>{label}</button>)}
  </div>
  return <Card className={now?'ring-1 ring-[var(--brand)] shadow-[0_9px_24px_rgba(185,71,42,0.15)]':''}>
    {log?<div className={log.liked?'relative':''}><button id={`meal-log-${index}`} onClick={onOpen} className={`w-full rounded-[26px] px-3.5 py-2.5 text-left transition-transform active:scale-[.97] motion-reduce:transition-none ${log.liked?'!pb-[24px]':''}`}>{header}{loggedBody}</button>{log.liked&&<CoachLink className={`coach-name absolute bottom-1.5 left-[64px] inline-flex items-center gap-1.5 text-sm ${mealMuted}`}><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M12 20.5 4 12a5 5 0 0 1 8-6 5 5 0 0 1 8 6Z"/></svg>Riya liked this</CoachLink>}</div>:now||expanded?<div className="p-3.5">{header}{actions}</div>:disabled?<div className="px-3.5 py-2.5">{header}</div>:<button onClick={()=>setExpanded(true)} aria-expanded={false} className="w-full rounded-[26px] px-3.5 py-2.5 text-left transition-transform active:scale-[.97] motion-reduce:transition-none">{header}</button>}
  </Card>
}

function Nutrition({ day,setDay,logs,onLog,onSnap,onOpen,focusMeal }:{day:number;setDay:(day:number)=>void;logs:MealLogs;onLog:(index:number,skip:boolean)=>void;onSnap:(index:number,search?:boolean)=>void;onOpen:(index:number)=>void;focusMeal:number|null}) {
  const [view,setView]=useState<'Today'|'Plan'>('Today')
  const todayLogs=logs[day]??{}
  const assigned=day!==0
  const current=focusMeal!==null&&!todayLogs[focusMeal]?focusMeal:mealPlan.findIndex((_,i)=>i>=2&&!todayLogs[i])
  const focusRef=useRef<HTMLDivElement>(null)
  useEffect(()=>{if(focusMeal!==null)focusRef.current?.scrollIntoView({block:'center'})},[focusMeal])
  return <>
    <main className="content tab-page meal-scope meal-today">
      <div className="mb-2.5 flex items-end justify-between gap-2">
        <div><p className="eyebrow">MEAL CHECK-IN</p><h1 tabIndex={-1} id="nutrition-title" className="text-[30px] leading-[1.12] font-medium tracking-tight">Nutrition</h1></div>
        <span className={`mb-0.5 flex shrink-0 items-center gap-1.5 text-sm ${mealMuted}`}><Icon name="clock" size={15}/>{mealClock}</span>
      </div>
      <div className="segmented !mb-2 !h-[50px] !p-[3px]" aria-label="Nutrition view">{(['Today','Plan'] as const).map(tab=><button key={tab} className={`${view===tab?'active':''} !text-sm`} aria-pressed={view===tab} onClick={()=>setView(tab)}>{tab}</button>)}</div>
      {view==='Plan'?<NutritionPlan/>:<>
        <div className="mb-2.5 grid grid-cols-[repeat(7,minmax(44px,1fr))] gap-0.5 overflow-x-auto rounded-[22px] bg-[var(--sunken)] p-1 shadow-[var(--inset)]" aria-label="Meal dates">
          {mealDays.map((date,i)=>{
            const complete=i<todayIndex&&Object.keys(logs[i]??{}).length===mealPlan.length
            return <button key={i} aria-label={`${date.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'})}${i===todayIndex?', today':''}${complete?', all meals logged':''}`} aria-pressed={day===i} onClick={()=>setDay(i)} className={`relative flex min-h-[46px] flex-col items-center justify-center rounded-[17px] pb-1 ${day===i?'bg-[var(--raised)] shadow-[var(--shadow)]':'text-[var(--muted)]'}`}><span className="text-xs">{date.toLocaleDateString('en-US',{weekday:'short'})}</span><strong className="text-sm">{date.getDate()}</strong>{(complete||i===todayIndex)&&<i className={`absolute bottom-0.5 size-1 rounded-full ${complete?'bg-[#1B6B40]':'bg-[var(--brand)]'}`}/>}</button>
          })}
        </div>
        {assigned?<><MealSummary logs={todayLogs}/><div className="mt-2 mb-1.5 flex items-center justify-between gap-2 px-0.5"><h2 className="text-lg font-semibold tracking-tight">{day===todayIndex?'Today’s meals':mealDays[day].toLocaleDateString('en-US',{month:'short',day:'numeric'})+' meals'}</h2><span className={`text-sm ${mealMuted}`}>{Object.keys(todayLogs).length} of 5 logged</span></div>
          <div className="grid gap-2">{mealPlan.map((meal,index)=><div key={`${day}-${meal.name}`} ref={day===todayIndex&&focusMeal===index?focusRef:undefined}><MealCard index={index} log={todayLogs[index]} now={day===todayIndex&&current===index} disabled={day>todayIndex} onLog={skip=>onLog(index,skip)} onSnap={()=>onSnap(index)} onOpen={()=>onOpen(index)}/></div>)}</div>
        </>:<Card className="mt-5 p-5"><span className="list-icon"><Icon name="food"/></span><h2 className="mt-3 text-xl font-semibold">Snap or search a meal</h2><p className={`mt-1 text-sm ${mealMuted}`}>No meal plan was assigned for this day.</p><button className={`mt-3 flex min-h-11 items-center gap-2 px-3 text-sm font-semibold ${mealWell}`} onClick={()=>onSnap(5,true)}><Icon name="search" size={17}/>Search foods</button>{todayLogs[5]&&<button className={`mt-3 w-full min-h-11 px-3 text-left text-sm ${mealWell}`} onClick={()=>onOpen(5)}>View logged meal · {todayLogs[5].kcal} kcal</button>}</Card>}
      </>}
    </main>
    {view==='Today'&&day<=todayIndex&&<button className={`meal-scope absolute right-5 bottom-[calc(83px+env(safe-area-inset-bottom))] z-[11] min-h-[46px] shadow-[0_5px_20px_rgba(110,47,28,.28)] ${mealCTA}`} onClick={()=>onSnap(assigned?(current<0?2:current):5)}><Icon name="camera" size={19}/>Snap a meal</button>}
  </>
}

type MealFlowState = {mode:'camera'|'logged'; day:number; index:number; search?:boolean}
const oilChoices=[{label:'None',kcal:0},{label:'1 tsp',kcal:40},{label:'1 tbsp',kcal:120},{label:'More',kcal:240}]
const mealTitle=(index:number)=>mealPlan[index]?.name??'Meal'

function MealSheet({ title,children,onClose }:{title:string;children:ReactNode;onClose:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const node=dialog.current
    const previous=document.activeElement
    node?.showModal()
    return ()=>{node?.close();if(previous instanceof HTMLElement&&previous.isConnected)previous.focus({preventScroll:true})}
  },[])
  return <dialog ref={dialog} aria-label={title} className="meal-scope fixed inset-x-0 top-auto bottom-[max(0px,calc(100dvh-844px))] m-0 mx-auto max-h-[79dvh] w-full max-w-[390px] overflow-auto rounded-t-[30px] bg-[var(--raised)] px-5 pt-3 pb-[calc(20px+env(safe-area-inset-bottom))] text-[var(--ink)] shadow-2xl backdrop:bg-black/55 motion-safe:animate-[meal-sheet_.34s_cubic-bezier(.18,.72,.26,1.12)_both] motion-reduce:animate-[meal-fade_.15s_ease_both]" onCancel={event=>{event.preventDefault();onClose()}} onClick={event=>{if(event.target===event.currentTarget){const rect=event.currentTarget.getBoundingClientRect();if(event.clientY<rect.top||event.clientX<rect.left||event.clientX>rect.right)onClose()}}}>
    <div className="grabber"/><div className="mb-2 flex items-center justify-between gap-2"><h2 className="text-xl font-semibold tracking-tight">{title}</h2><button className="icon-button pale" aria-label="Close sheet" onClick={onClose}><Icon name="close" size={18}/></button></div>
    {children}
  </dialog>
}

function MealSearch({ onChoose, autoFocus=false }:{onChoose:(food:MealFood)=>void;autoFocus?:boolean}) {
  const [query,setQuery]=useState('')
  const results=foodCatalog.filter(food=>food.name.toLowerCase().includes(query.trim().toLowerCase()))
  return <>
    <label className={`mb-3 flex min-h-12 items-center gap-2 px-3 ${mealWell}`}><Icon name="search" size={18}/><input autoFocus={autoFocus} type="search" aria-label="Search foods" placeholder="Search foods" className="min-h-11 min-w-0 flex-1 bg-transparent px-1 text-base" value={query} onChange={event=>setQuery(event.target.value)}/></label>
    <div className="grid divide-y divide-[var(--line)]">{results.map(food=><button className="flex min-h-12 items-center justify-between gap-2 px-1 text-left text-sm" key={food.name} onClick={()=>onChoose({...food})}><span>{food.name}</span><span className={`shrink-0 ${mealMuted}`}>{Math.round(food.kcal*food.portion)} kcal <span aria-hidden>＋</span></span></button>)}{!results.length&&<p className={`py-3 text-sm ${mealMuted}`}>No matches. Try rice, dal, or roti.</p>}</div>
  </>
}

function MealTotals({ index,kcal,protein }:{index:number;kcal:number;protein:number}) {
  const meal=mealPlan[index]
  const good=meal&&Math.abs(kcal-meal.kcal)<=meal.kcal*.1
  return <Card className="p-3.5">
    <p className={`text-sm ${mealMuted}`}>This meal</p><p className="mt-0.5 text-lg font-semibold">~<MealRoll value={fmtMeal(kcal)}/> kcal · <MealRoll value={protein}/> g protein</p>
    {meal&&<div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-2"><p className={`text-sm ${mealMuted}`}>Planned {meal.kcal} kcal · {meal.protein} g</p><MealBadge good={good} warn={!good}>{good?'Close to plan':'Off plan'}</MealBadge></div>}
  </Card>
}

function MealLogged({ index,log,onClose,onReply }:{index:number;log:MealLog;onClose:()=>void;onReply:(message:string)=>void}) {
  const [reply,setReply]=useState('')
  const meal=mealPlan[index]
  return <div className="grid gap-3">
    {log.photo&&<MealImage src={log.photo} alt={`${mealTitle(index)} photo`} className="h-48 w-full rounded-3xl object-[center_52%]"/>}
    <div><p className="eyebrow">LOGGED · {log.time}</p><h1 className="mt-1 text-[28px] leading-tight font-semibold tracking-tight">{mealTitle(index)}</h1></div>
    <Card className="p-4"><MealBadge good={log.onPlan} warn={log.kind==='else'&&!log.onPlan}>{log.kind==='skip'?'Skipped':log.kind==='plan'?'As planned':log.onPlan?'Close to plan':'Off plan'}</MealBadge>
      {log.kind!=='skip'&&<div className="mt-2 divide-y divide-[var(--line)]">
        {log.foods?.map((food,i)=><div className="flex min-h-10 items-center justify-between gap-2 text-sm" key={`${food.name}-${i}`}><span>{food.name}</span><span className={`text-right ${mealMuted}`}>{portionLabel(food)} · {Math.round(food.kcal*food.portion)} kcal</span></div>)??meal?.items.map(item=><p className="py-2 text-sm" key={item}>{item}</p>)}
        {!!log.oil&&<div className="flex justify-between py-2 text-sm"><span>Cooking oil</span><span>{log.oil} kcal</span></div>}
      </div>}
      <div className="mt-2 grid grid-cols-2 gap-2 border-t border-[var(--line)] pt-2 text-sm">
        <div><span className={mealMuted}>Eaten</span><strong className="block">{log.kind==='else'?'~':''}{log.kcal} kcal · {log.protein} g</strong></div>
        <div><span className={mealMuted}>Planned</span><strong className="block">{meal?`${meal.kcal} kcal · ${meal.protein} g`:'No plan assigned'}</strong></div>
      </div>
    </Card>
    <Card className="p-4"><div className="flex items-start gap-2.5"><CoachLink className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--soft)] text-sm font-semibold text-[var(--brand-ink)]">R</CoachLink><div><h2 className="text-sm font-semibold"><CoachLink className="coach-name">Riya · Coach</CoachLink></h2><p className={`mt-0.5 text-sm ${mealMuted}`}>{log.coach??(log.liked?<CoachLink className="coach-name">Riya liked this</CoachLink>:'No coach reply yet.')}</p></div></div>
      <div aria-live="polite" className="grid gap-2">{log.replies?.map((message,i)=><p className="mt-2 justify-self-end rounded-2xl bg-[var(--soft)] px-3 py-2 text-sm break-all" key={i}><strong>You: </strong>{message}</p>)}</div>
      <form className="mt-3 flex gap-1.5" onSubmit={event=>{event.preventDefault();if(reply.trim()){onReply(reply.trim());setReply('')}}}><input className={`min-h-11 min-w-0 flex-1 px-3 text-base ${mealWell}`} placeholder="Reply to Riya" aria-label="Reply to Riya" value={reply} onChange={event=>setReply(event.target.value)}/><button className={`${mealCTA} disabled:bg-[var(--sunken)] disabled:text-[var(--muted)]`} disabled={!reply.trim()} type="submit">Send</button></form>
      <p className={`mt-2 text-sm ${mealMuted}`}>Coaching and replies are simulated in this preview.</p>
    </Card><button className="secondary" onClick={onClose}>Back to meals</button>
  </div>
}

function MealFlow({ flow, log, permission,onAllow,onClose,onSave,onReply }:{flow:MealFlowState;log?:MealLog;permission:boolean;onAllow:()=>void;onClose:()=>void;onSave:(index:number,log:MealLog)=>void;onReply:(message:string)=>void}) {
  const [screen,setScreen]=useState<'camera'|'analysis'|'review'|'search'>(flow.search?'search':'camera')
  const [index,setIndex]=useState(flow.index)
  const [mode,setMode]=useState<'Meal'|'Barcode'>('Meal')
  const [sheet,setSheet]=useState<'target'|'permission'|'food'|null>(flow.mode==='camera'&&!flow.search&&!permission?'permission':null)
  const [photo,setPhoto]=useState<string>()
  const [foods,setFoods]=useState<MealFood[]>([])
  const [oil,setOil]=useState(1)
  const [swap,setSwap]=useState<number|null>(null)
  const [flash,setFlash]=useState(false)
  const [shutter,setShutter]=useState(false)
  const [recognize,setRecognize]=useState(false)
  const [scanCount,setScanCount]=useState(0)
  const fileInput=useRef<HTMLInputElement>(null)
  const flowFocus=useRef<HTMLButtonElement>(null)
  const scrollArea=useRef<HTMLElement>(null)
  const captureTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
  useEffect(()=>()=>clearTimeout(captureTimer.current),[])
  useEffect(()=>{
    if(!sheet){scrollArea.current?.scrollTo(0,0);flowFocus.current?.focus({preventScroll:true})}
  },[screen,flow.mode]) // Each new step starts at its heading and back control.
  useEffect(()=>{
    if(screen!=='analysis')return
    setScanCount(0)
    const chips=recognize?scanFoods.map((_,position)=>setTimeout(()=>setScanCount(position+1),300+position*150)):[]
    const finish=setTimeout(()=>{
      if(recognize){setFoods(scanFoods.map(food=>({...food})));setOil(1);setScreen('review')}
      else{setFoods([]);setOil(0);setScreen('search')}
    },1320)
    return ()=>{chips.forEach(clearTimeout);clearTimeout(finish)}
  },[screen,recognize])
  const kcal=foods.reduce((sum,food)=>sum+Math.round(food.kcal*food.portion),oilChoices[oil].kcal)
  const protein=Math.round(foods.reduce((sum,food)=>sum+food.protein*food.portion,0)*10)/10
  const capture=(src:string,sample:boolean)=>{
    setPhoto(src);setRecognize(sample&&mode==='Meal')
    setShutter(true)
    clearTimeout(captureTimer.current)
    captureTimer.current=setTimeout(()=>{setShutter(false);setScreen('analysis')},165)
  }
  const back=()=>{
    if(flow.mode==='logged'||screen==='camera'||(screen==='search'&&flow.index===5))onClose()
    else {setScreen('camera');setPhoto(undefined)}
  }
  const chooseFood=(food:MealFood)=>{
    setFoods(current=>swap===null?[...current,food]:current.map((item,i)=>i===swap?food:item))
    setSheet(null);setSwap(null);setScreen('review')
  }
  const save=()=>{
    const target=mealPlan[index]
    const onPlan=!!target&&Math.abs(kcal-target.kcal)<=target.kcal*.1
    onSave(index,{kind:'else',kcal,protein,onPlan,photo,foods,oil:oilChoices[oil].kcal,time:mealClock,coach:index===2&&recognize&&onPlan?'Nice plate. Keep the curd, good protein.':undefined})
  }
  const camera=flow.mode!=='logged'&&screen==='camera'
  const analysing=flow.mode!=='logged'&&screen==='analysis'
  const frameDark='grid size-11 place-items-center rounded-full bg-black/55 text-white'
  return <>
    {camera?<main className="meal-scope absolute inset-0 flex flex-col overflow-y-auto bg-[#121212] text-white" onKeyDown={event=>{if(event.key==='Escape'&&!sheet)onClose()}}>
      <header className="z-10 flex items-center justify-between gap-2 px-5 pt-[calc(16px+env(safe-area-inset-top))] pb-3">
        <button ref={flowFocus} className={frameDark} onClick={onClose} aria-label="Close camera"><Icon name="close" size={22}/></button>
        <span className="rounded-full border border-white/25 px-3 py-1.5 text-xs font-semibold tracking-wide"><span className="mr-1.5 inline-block size-1.5 rounded-full bg-[#F58D72] align-middle"/>Smart scan · Beta</span>
        <button className={`${frameDark} ${flash?'!bg-[#F6DDD4] !text-[#74321D]':''}`} aria-label="Flash" aria-pressed={flash} onClick={()=>setFlash(!flash)}><Icon name="bolt" size={21}/></button>
      </header>
      <div className="relative isolate flex min-h-[290px] flex-1 flex-col items-center justify-center gap-4 overflow-hidden px-5 py-3">
        <MealImage src={lunchPhoto} alt="" className="pointer-events-none absolute inset-0 -z-10 size-full scale-125 opacity-25 blur-lg"/>
        <p className="rounded-full bg-[#1C1B1A] px-3 py-2 text-center text-sm">{mode==='Meal'?'Shoot from above · whole plate in frame':'Fit the barcode inside the frame'}</p>
        <div className="relative aspect-square w-full max-w-[334px] rounded-[28px] border border-white/65 p-1">
          <MealImage src={lunchPhoto} alt="Overhead view of rice, dal, curd and vegetable sabzi on a steel thali" className="size-full rounded-[23px]"/>
          {['top-0 left-0 rounded-tl-[27px] border-t-[3px] border-l-[3px]','top-0 right-0 rounded-tr-[27px] border-t-[3px] border-r-[3px]','bottom-0 left-0 rounded-bl-[27px] border-b-[3px] border-l-[3px]','bottom-0 right-0 rounded-br-[27px] border-b-[3px] border-r-[3px]'].map(corner=><i key={corner} className={`pointer-events-none absolute size-9 border-white ${corner}`}/>)}
          {mode==='Barcode'&&<span className="absolute inset-x-[15%] top-1/2 border-t-2 border-[#F58D72]"/>}
        </div>
      </div>
      <footer className="z-10 grid justify-items-center gap-2 bg-[#121212] px-5 pt-3 pb-[calc(15px+env(safe-area-inset-bottom))]">
        <button className="flex min-h-11 items-center gap-2 rounded-full bg-white/12 px-4 text-sm font-semibold" onClick={()=>setSheet('target')}>Logging to {mealTitle(index)} <span className="rotate-90"><Icon name="arrow" size={15}/></span></button>
        <div className="grid w-full grid-cols-3 items-center justify-items-center">
          <button className="size-12 overflow-hidden rounded-[13px] border border-white/60" aria-label="Pick a meal photo from gallery" onClick={()=>fileInput.current?.click()}><MealImage src={breakfastPhoto} alt="" className="size-full"/></button>
          <button className="grid size-[70px] place-items-center rounded-full border-2 border-white transition-transform active:scale-[.94] motion-reduce:transition-none" aria-label="Take photo" disabled={shutter} onClick={()=>capture(lunchPhoto,true)}><span className="size-[58px] rounded-full bg-white"/></button>
          <button className="min-h-11 rounded-full px-2 text-sm" onClick={()=>{setPhoto(undefined);setFoods([]);setOil(0);setRecognize(false);setScreen('search')}}>Search</button>
        </div>
        <div className="flex gap-1 rounded-full bg-white/12 p-1" aria-label="Camera mode">{(['Meal','Barcode'] as const).map(choice=><button className={`min-h-11 rounded-full px-4 text-sm font-semibold ${choice===mode?'bg-white text-[#111]':'text-white'}`} key={choice} aria-pressed={choice===mode} onClick={()=>setMode(choice)}>{choice}</button>)}</div>
        <p className="text-xs text-[#C6C6C6]">Demo viewfinder</p>
        <input ref={fileInput} type="file" accept="image/*" hidden onChange={event=>{const file=event.target.files?.[0];if(!file)return;const reader=new FileReader();reader.onload=()=>{if(typeof reader.result==='string')capture(reader.result,false)};reader.readAsDataURL(file);event.target.value=''}}/>
      </footer>
      {shutter&&<div className={`pointer-events-none absolute inset-0 z-20 bg-white ${flash?'opacity-100':'opacity-85'} animate-[meal-flash_.165s_ease-out_both] motion-reduce:hidden`}/>}
    </main>:<main ref={scrollArea} className="meal-scope absolute inset-0 overflow-y-auto bg-[var(--canvas)] px-5 pt-[calc(12px+env(safe-area-inset-top))] pb-[calc(24px+env(safe-area-inset-bottom))] motion-reduce:animate-[meal-fade_.15s_ease_both]">
      <header className="mb-3 flex min-h-11 items-center gap-3"><button ref={flowFocus} className="icon-button pale" onClick={back} aria-label="Back"><span className="rotate-180"><Icon name="arrow" size={19}/></span></button><span className="text-sm font-semibold">Meal check-in</span>{flow.mode==='logged'&&<span className="ml-auto"><MealBadge>Session only</MealBadge></span>}</header>
      {flow.mode==='logged'&&log?<MealLogged index={index} log={log} onClose={onClose} onReply={onReply}/>:analysing?<div className="grid min-h-[min(630px,78dvh)] content-center gap-4 text-center" role="status">
        <div className="relative aspect-square overflow-hidden rounded-3xl bg-[#292827] motion-safe:animate-[meal-photo-in_.25s_ease-out_both]">
          {photo&&<MealImage src={photo} alt="Meal being analysed" className="size-full"/>}
          <span className="absolute inset-x-0 top-0 h-1 bg-[#FFC4AF] shadow-[0_0_18px_4px_#DC6444] animate-[meal-scan_1.2s_ease-in-out_infinite] [--scan-distance:min(calc(100vw-44px),346px)] motion-reduce:hidden"/>
          {recognize&&['Rice','Dal','Curd','Sabzi'].slice(0,scanCount).map((item,i)=><span className={`absolute rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-[#151515] shadow-lg motion-safe:animate-[meal-pop_.22s_ease-out_both] motion-reduce:hidden ${['bottom-[25%] left-[23%]','top-[22%] left-[43%]','top-[40%] left-[12%]','top-[37%] right-[10%]'][i]}`} key={item}>{item}</span>)}
        </div><div><p className="eyebrow">SMART SCAN · BETA</p><h1 className="mt-1 text-[27px] font-semibold tracking-tight">Finding foods…</h1></div>
        <div className="hidden h-1.5 overflow-hidden rounded-full bg-[var(--sunken)] motion-reduce:block"><div className="h-full w-full origin-left rounded-full bg-[#B9472A] animate-[meal-progress_1.3s_linear_both]"/></div>
      </div>:screen==='search'?<div className="grid gap-3">
        {photo&&<MealImage src={photo} alt="Captured meal" className="h-40 w-full rounded-3xl"/>}
        <div><p className="eyebrow">{mealTitle(index)}</p><h1 className="mt-1 text-[25px] leading-tight font-semibold tracking-tight">{photo?"We couldn't tell what's on the plate. Search instead.":'Search for a food'}</h1></div>
        <Card className="p-4"><MealSearch onChoose={chooseFood}/></Card>
        {!photo&&flow.index===5&&<button className={mealCTA} onClick={()=>{setScreen('camera');if(!permission)setSheet('permission')}}><Icon name="camera" size={18}/>Snap a meal</button>}
      </div>:<div className="grid gap-3">
        {photo&&<MealImage src={photo} alt="Meal photo for portion review" className="h-40 w-full rounded-3xl object-[center_51%]"/>}
        <div><p className="eyebrow">REVIEW YOUR MEAL</p><h1 className="mt-1 text-[25px] leading-tight font-semibold tracking-tight">{mealTitle(index)} · check portions</h1></div>
        <Card className="divide-y divide-[var(--line)] px-3.5">
          {foods.map((food,i)=><div key={i} className="py-1">
            <div className="flex items-center justify-between gap-1"><button className="min-h-11 text-left text-sm font-semibold underline decoration-[var(--line)] underline-offset-4" aria-label={`Swap ${food.name}`} onClick={()=>{setSwap(i);setSheet('food')}}>{food.name}</button><MealBadge good={!food.check} warn={food.check}>{food.check?'Check this':'Looks right'}</MealBadge><button className="grid size-11 shrink-0 place-items-center rounded-full text-[var(--muted)]" aria-label={`Remove ${food.name}`} onClick={()=>setFoods(previous=>previous.filter((_,pos)=>pos!==i))}><Icon name="close" size={16}/></button></div>
            <div className="flex items-center justify-between gap-1 pb-1"><div className={`flex items-center gap-1 pr-1 ${mealWell}`}><button className="grid size-11 shrink-0 place-items-center rounded-2xl disabled:opacity-45" aria-label={`Decrease ${food.name} portion`} disabled={food.portion<=.5} onClick={()=>setFoods(previous=>previous.map((item,pos)=>pos===i?{...item,portion:item.portion-.5}:item))}><Icon name="minus" size={16}/></button><span className="min-w-[63px] text-center text-sm"><MealRoll value={portionLabel(food)}/></span><button className="grid size-11 shrink-0 place-items-center rounded-2xl" aria-label={`Increase ${food.name} portion`} onClick={()=>setFoods(previous=>previous.map((item,pos)=>pos===i?{...item,portion:item.portion+.5}:item))}><Icon name="plus" size={16}/></button></div><span className={`text-right text-sm ${mealMuted}`}>{Math.round(food.grams*food.portion)} g<br/><strong className="text-[var(--ink)]"><MealRoll value={Math.round(food.kcal*food.portion)}/> kcal</strong></span></div>
          </div>)}
          <button className="flex min-h-11 w-full items-center gap-1.5 text-sm font-semibold text-[var(--brand-ink)]" onClick={()=>{setSwap(null);setSheet('food')}}><Icon name="plus" size={17}/>Add food</button>
        </Card>
        <Card className="p-3.5"><div className="flex items-center justify-between gap-1"><h2 className="text-sm font-semibold">Cooking oil?</h2><span className={`text-sm ${mealMuted}`}>+{oilChoices[oil].kcal} kcal</span></div><div className="mt-2 grid grid-cols-4 gap-1">{oilChoices.map((choice,i)=><button key={choice.label} aria-pressed={i===oil} className={`min-h-11 rounded-full px-0.5 text-sm font-semibold ${oil===i?'bg-[var(--soft)] text-[var(--brand-ink)] ring-1 ring-[var(--brand)]':mealWell}`} onClick={()=>setOil(i)}>{choice.label}</button>)}</div><p className={`mt-2 text-sm ${mealMuted}`}>Photos often miss oil and ghee.</p></Card>
        <MealTotals index={index} kcal={kcal} protein={protein}/>
        <p className={`text-sm ${mealMuted}`}>Photo estimates can be off. Adjust portions if needed.</p>
        <button className={`${mealCTA} disabled:bg-[var(--sunken)] disabled:text-[var(--muted)]`} disabled={!foods.length} onClick={save}>Save to {mealTitle(index).toLowerCase()}</button>
        <button className="min-h-11 text-sm font-semibold text-[var(--brand-ink)]" onClick={()=>{setScreen('camera');if(!permission)setSheet('permission')}}>{photo?'Retake photo':'Take a photo instead'}</button>
      </div>}
    </main>}
    {sheet==='permission'&&<MealSheet title="Allow camera to snap your meals" onClose={onClose}><p className={`mb-4 text-sm ${mealMuted}`}>This preview uses a sample plate and does not access your camera. You can also pick a photo from your gallery.</p><button className={`mb-1 w-full ${mealCTA}`} onClick={()=>{onAllow();setSheet(null);requestAnimationFrame(()=>flowFocus.current?.focus())}}>Allow</button><button className="min-h-11 w-full text-sm font-semibold text-[var(--brand-ink)]" onClick={onClose}>Not now</button></MealSheet>}
    {sheet==='target'&&<MealSheet title="Choose a meal" onClose={()=>setSheet(null)}><div className="grid divide-y divide-[var(--line)]">{(flow.day===0?[{name:'Meal',index:5}]:mealPlan.map((meal,i)=>({name:meal.name,index:i}))).map(meal=><button key={meal.index} aria-pressed={meal.index===index} className="flex min-h-12 items-center justify-between text-left text-sm" onClick={()=>{setIndex(meal.index);setSheet(null)}}>{meal.name}{meal.index===index&&<Icon name="check" size={17}/>}</button>)}</div></MealSheet>}
    {sheet==='food'&&<MealSheet title={swap===null?'Add food':'Swap food'} onClose={()=>setSheet(null)}><MealSearch autoFocus onChoose={chooseFood}/></MealSheet>}
  </>
}

function HomeMeals({ logs,onLog }:{logs:Record<number,MealLog>;onLog:(index:number)=>void}) {
  const next=mealPlan.findIndex((_,i)=>!logs[i])
  const count=Object.keys(logs).length
  const onPlan=Object.values(logs).filter(log=>log.onPlan).length
  return <Card className="meal-scope mb-9 p-4">
    <div className="flex items-center gap-2.5"><span className="list-icon"><Icon name="food" size={19}/></span><div><h2 className="text-lg font-semibold tracking-tight">Meals</h2><p className={`text-sm ${mealMuted}`}>{count} of 5 meals logged · {onPlan} on plan</p></div></div>
    <div className="mt-3 flex gap-2" role="img" aria-label={mealPlan.map((meal,i)=>`${meal.name}: ${logs[i]?(logs[i].onPlan?'on plan':logs[i].kind==='skip'?'skipped':'off plan'):'upcoming'}`).join(', ')}>{mealPlan.map((meal,i)=><i className={`size-2.5 rounded-full border ${!logs[i]?'border-[var(--muted)]':logs[i].onPlan?'border-[#1B6B40] bg-[#1B6B40]':logs[i].kind==='skip'?'border-[var(--muted)] bg-[var(--muted)]':'border-[#946200] bg-[#C38A29]'}`} key={meal.name}/>)}</div>
    {next>=0&&<div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--line)] pt-2"><p className="text-sm"><strong>{mealPlan[next].name}</strong> <span className={mealMuted}>· {mealPlan[next].food}</span></p><button className={mealCTA} onClick={()=>onLog(next)}>Log</button></div>}
  </Card>
}
