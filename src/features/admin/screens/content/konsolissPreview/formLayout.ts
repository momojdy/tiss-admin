// Request fields are measured in density-independent pixels, never percentages of a sheet.
export const requestFieldLayout={flexGrow:0,flexShrink:0,flexBasis:'auto',minHeight:44,maxHeight:64} as const;
export const requestMessageLayout={...requestFieldLayout,height:112,maxHeight:112,textAlignVertical:'top'} as const;
// Short sourcing notes and chat composers keep their existing compact presentation.
export const shortNoteLayout={flexGrow:0,flexShrink:0,flexBasis:'auto',minHeight:66,maxHeight:112,textAlignVertical:'top'} as const;
export const chatMessageLayout={minHeight:44,maxHeight:100,textAlignVertical:'top'} as const;
