// A projection belongs to one stationary native camera epoch. Old async native results cannot publish.
export function createProjectionClock(){let epoch=0,moving=false;return{begin(){moving=true;epoch++;},settle(){moving=false;},invalidate(){epoch++;},start(){return moving?null:++epoch;},accept(ticket:number){return !moving&&ticket===epoch;}};}
