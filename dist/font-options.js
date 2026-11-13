export const DEFAULT_FONT='orbitron';
export const FONT_OPTIONS=[
 {id:'current',name:'Original · system sans',family:'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',description:'The original DeepSim look.'},
 {id:'dm-sans',name:'DM Sans · minimal',family:'"DM Sans", sans-serif',description:'Clean, quiet and easy to read.'},
 {id:'manrope',name:'Manrope · soft geometric',family:'Manrope, sans-serif',description:'Minimal with rounder, more distinctive shapes.'},
 {id:'space-grotesk',name:'Space Grotesk · technical',family:'"Space Grotesk", sans-serif',description:'A little more character with a technical feel.'},
 {id:'orbitron',name:'Orbitron · sci-fi (default)',family:'Orbitron, sans-serif',description:'The deliberately bold, futuristic option.'}
];
export const normalizeFont=id=>FONT_OPTIONS.some(f=>f.id===id)?id:DEFAULT_FONT;
export function applyFont(id,root=document.documentElement){
 const font=FONT_OPTIONS.find(f=>f.id===normalizeFont(id));root.style.setProperty('--ui-font',font.family);root.dataset.font=font.id;return font;
}
