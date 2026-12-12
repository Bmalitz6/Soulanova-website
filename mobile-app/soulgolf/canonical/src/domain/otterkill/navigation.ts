export function holeIndex(number:number){if(!Number.isInteger(number)||number<1||number>18)throw Error('Choose a numbered hole from 1 to 18');return number-1;}
export function adjacentHole(number:number,direction:-1|1){holeIndex(number);return Math.max(1,Math.min(18,number+direction));}
