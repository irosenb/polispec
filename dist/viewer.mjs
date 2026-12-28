// Orthographic canvas viewer, adapted from the original Tecton Studio viewer.
import { footprintCorners, halfExtents, streetCenterline } from './geometry.mjs';
export const palette = { glass:'#729eae', brick:'#b47760', concrete:'#a4aca8', limestone:'#c4bca3', metal:'#9daab9', timber:'#b28e64', street:'#52616b', park:'#6a956c', station:'#c29c58', plaza:'#a7aaa1' };
function shade(hexColor, multiplier) {
    return '#' + hexColor.slice(1).match(/../g).map(channel => Math.round(Math.max(0, Math.min(255, parseInt(channel, 16) * multiplier))).toString(16).padStart(2, '0')).join('');
}
function rectangle(centerX, centerY, width, depth, elevation = 0) {
    return [[centerX-width/2,centerY-depth/2,elevation], [centerX+width/2,centerY-depth/2,elevation], [centerX+width/2,centerY+depth/2,elevation], [centerX-width/2,centerY+depth/2,elevation]];
}
export class Viewer {
    constructor(canvas) {
        this.canvas = canvas;
        this.context = canvas.getContext('2d');
        this.model = null;
        this.unit = 'ft';
        this.zoom = 1;
        this.yaw = -0.65;
        this.pitch = 0.60;
        this.activePointers = new Map();
        this.showRelations = true;
        this.showLabels = true;
        new ResizeObserver(() => this.draw()).observe(canvas);
        canvas.addEventListener('pointerdown', event => {
            this.activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
            canvas.setPointerCapture(event.pointerId);
        });
        canvas.addEventListener('pointermove', event => {
            const previous = this.activePointers.get(event.pointerId);
            if (!previous) return;
            const current = { x: event.clientX, y: event.clientY };
            if (this.activePointers.size === 2) {
                const other = [...this.activePointers.entries()].find(([id]) => id !== event.pointerId)[1];
                const oldDistance = Math.hypot(previous.x-other.x, previous.y-other.y);
                const newDistance = Math.hypot(current.x-other.x, current.y-other.y);
                if (oldDistance > 0) this.zoom = Math.max(0.45, Math.min(4, this.zoom * newDistance / oldDistance));
            } else {
                this.yaw += (current.x-previous.x)*0.009;
                this.pitch = Math.max(0, Math.min(Math.PI/2, this.pitch+(current.y-previous.y)*0.007));
            }
            this.activePointers.set(event.pointerId, current);
            this.draw();
        });
        for (const eventName of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(eventName, event => this.activePointers.delete(event.pointerId));
        canvas.addEventListener('wheel', event => {
            event.preventDefault();
            this.zoom = Math.max(0.45, Math.min(4, this.zoom*Math.exp(-event.deltaY*0.0011)));
            this.draw();
        }, { passive: false });
    }
    setModel(model) { this.model = model; this.draw(); }
    view(viewName) {
        this.zoom = 1;
        this.yaw = viewName === 'iso' ? -0.65 : 0;
        this.pitch = viewName === 'top' ? Math.PI/2 : viewName === 'front' ? 0 : 0.60;
        this.draw();
    }
    draw() {
        const { canvas, context, model } = this;
        const viewportWidth = canvas.clientWidth;
        const viewportHeight = canvas.clientHeight;
        if (!viewportWidth || !viewportHeight) return;
        const pixelRatio = Math.min(devicePixelRatio || 1, 2);
        canvas.width = Math.round(viewportWidth*pixelRatio);
        canvas.height = Math.round(viewportHeight*pixelRatio);
        context.scale(pixelRatio,pixelRatio);
        const background = context.createLinearGradient(0,0,0,viewportHeight);
        background.addColorStop(0,'#27353b');
        background.addColorStop(1,'#151e23');
        context.fillStyle = background;
        context.fillRect(0,0,viewportWidth,viewportHeight);
        if (!model) return;
        const cosineYaw = Math.cos(this.yaw), sineYaw = Math.sin(this.yaw);
        const cosinePitch = Math.cos(this.pitch), sinePitch = Math.sin(this.pitch);
        function transform([east,south,height]) {
            const horizontal = east*cosineYaw - south*sineYaw;
            const cameraDepth = east*sineYaw + south*cosineYaw;
            return [horizontal,cameraDepth*sinePitch-height*cosinePitch,cameraDepth*cosinePitch+height*sinePitch];
        }
        const siteWidth = model.site.width, siteDepth = model.site.depth;
        const margin = Math.max(siteWidth,siteDepth)*0.07;
        const points = rectangle(0,0,siteWidth+margin*2,siteDepth+margin*2).map(transform);
        for (const object of model.objects) {
            points.push(...footprintCorners(object, object.height).map(transform));
            points.push(...footprintCorners(object).map(transform));
        }
        const minHorizontal = Math.min(...points.map(point => point[0]));
        const maxHorizontal = Math.max(...points.map(point => point[0]));
        const minVertical = Math.min(...points.map(point => point[1]));
        const maxVertical = Math.max(...points.map(point => point[1]));
        const scale = Math.min(Math.max(1,viewportWidth-60)/(maxHorizontal-minHorizontal || 1), Math.max(1,viewportHeight-125)/(maxVertical-minVertical || 1))*this.zoom;
        function project(point) {
            const [horizontal,vertical,cameraDepth] = transform(point);
            return [viewportWidth/2+(horizontal-(minHorizontal+maxHorizontal)/2)*scale, viewportHeight/2+10+(vertical-(minVertical+maxVertical)/2)*scale,cameraDepth];
        }
        function line(start,end,color,width=1) {
            const [startX,startY] = project(start), [endX,endY] = project(end);
            context.beginPath(); context.moveTo(startX,startY); context.lineTo(endX,endY);
            context.strokeStyle=color; context.lineWidth=width; context.stroke();
        }
        function polygon(vertices,fill,stroke) {
            context.beginPath();
            vertices.forEach((point,index) => { const [positionX,positionY] = project(point); if(index) context.lineTo(positionX,positionY); else context.moveTo(positionX,positionY); });
            context.closePath();
            if(fill){context.fillStyle=fill;context.fill();}
            if(stroke){context.strokeStyle=stroke;context.lineWidth=0.65;context.stroke();}
        }
        const gridExtent = Math.max(siteWidth,siteDepth)*0.75;
        for(let gridIndex=-12;gridIndex<=12;gridIndex++){
            const offset=gridIndex*gridExtent/12;
            line([offset,-gridExtent,0],[offset,gridExtent,0],'#3d515a66',0.6);
            line([-gridExtent,offset,0],[gridExtent,offset,0],'#3d515a66',0.6);
        }
        polygon(rectangle(0,0,siteWidth,siteDepth),'#435152','#8a9d96');
        // Draw all road outlines first, then all road fills, so intersecting
        // corridors read as continuous pavement rather than stacked rectangles.
        const streets = model.objects.filter(object => object.type === 'street');
        for (const street of streets) polygon(footprintCorners(street, 0.015), null, '#a1b2a8');
        for (const street of streets) polygon(footprintCorners(street, 0.015), palette.street);
        context.setLineDash([5, 5]);
        for (const street of streets) {
            const [start, end] = streetCenterline(street, 0.03);
            line(start, end, '#e3c675', 1.3);
        }
        context.setLineDash([]);
        for (const object of model.objects.filter(object => object.type !== 'street')) {
            const surface = footprintCorners(object, 0.015);
            polygon(surface, object.type === 'building' ? '#586762' : palette[object.type] || '#788c86', '#a1b2a8');
            if(object.type==='park'){
                for(let rowIndex=1;rowIndex<=3;rowIndex++) for(let columnIndex=1;columnIndex<=3;columnIndex++){
                    const [treeX,treeY]=project([object.x-object.width/2+object.width*columnIndex/4,object.y-object.depth/2+object.depth*rowIndex/4,0.15]);
                    context.fillStyle='#345c45';context.beginPath();context.ellipse(treeX,treeY,Math.min(5,object.width*scale/10),Math.min(4,object.depth*scale/10),0,0,Math.PI*2);context.fill();
                }
            }
        }
        // Show the actual edge-to-edge dependency links, rather than arbitrary coordinates.
        if(this.showRelations){
            const objectByName = new Map(model.objects.map(object=>[object.name,object]));
            context.setLineDash([4,4]);
            for(const object of model.objects){
                const target=objectByName.get(object.placement.reference);
                if(!target)continue;
                const direction=object.placement.direction;
                // A crossing already has visible road centerlines meeting at the junction.
                if (direction === 'crosses') continue;
                const targetExtents = halfExtents(target);
                const objectExtents = halfExtents(object);
                const horizontal=direction==='east_of'||direction==='west_of';
                const sign=direction==='east_of'||direction==='south_of'?1:-1;
                const start=horizontal?[target.x+sign*targetExtents.east,target.y,0.1]:[target.x,target.y+sign*targetExtents.south,0.1];
                const end=horizontal?[object.x-sign*objectExtents.east,object.y,0.1]:[object.x,object.y-sign*objectExtents.south,0.1];
                line(start,end,'#f3d79b',1.6);
            }
            context.setLineDash([]);
        }
        const faces=[];
        const cameraDirection=[sineYaw*cosinePitch,cosineYaw*cosinePitch,sinePitch];
        function centerDepth(vertices){return vertices.reduce((total,point)=>total+transform(point)[2],0)/vertices.length;}
        for(const building of model.buildings){
            for(const [floorIndex,floor] of building.floors.entries()){
                const base=rectangle(building.x,building.y,floor.width,floor.depth,floor.z);
                const roof=rectangle(building.x,building.y,floor.width,floor.depth,floor.z+floor.height);
                for(let sideIndex=0;sideIndex<4;sideIndex++){
                    const normal=[[0,-1],[1,0],[0,1],[-1,0]][sideIndex];
                    if(normal[0]*cameraDirection[0]+normal[1]*cameraDirection[1]<=0.00001)continue;
                    const followingSide=(sideIndex+1)%4;
                    const vertices=[base[sideIndex],base[followingSide],roof[followingSide],roof[sideIndex]];
                    faces.push({vertices,depth:centerDepth(vertices),floor,sideIndex});
                }
                const nextFloor=building.floors[floorIndex+1];
                if((!nextFloor||nextFloor.width!==floor.width||nextFloor.depth!==floor.depth)&&sinePitch>0.0001){
                    faces.push({vertices:roof,depth:centerDepth(roof),floor,roof:true});
                }
            }
        }
        faces.sort((first,second)=>first.depth-second.depth);
        for(const face of faces){
            if(face.roof){polygon(face.vertices,'#b4bdb6','#dae3d6');continue;}
            const material=palette[face.floor.material]||palette.glass;
            const illumination=[0.84,1.03,1.08,0.72][face.sideIndex];
            polygon(face.vertices,shade(material,illumination),'#26343a');
            const [start,end]=face.vertices;
            const span=Math.hypot(end[0]-start[0],end[1]-start[1]);
            const bayCount=Math.max(1,Math.min(28,Math.round(span/11)));
            if(span*scale/bayCount<2.5)continue;
            function windowPoint(fraction,elevation){return [start[0]+(end[0]-start[0])*fraction,start[1]+(end[1]-start[1])*fraction,elevation];}
            for(let bayIndex=0;bayIndex<bayCount;bayIndex++){
                const left=(bayIndex+0.12)/bayCount,right=(bayIndex+0.88)/bayCount;
                const low=face.floor.z+face.floor.height*0.18,high=face.floor.z+face.floor.height*0.84;
                polygon([windowPoint(left,low),windowPoint(right,low),windowPoint(right,high),windowPoint(left,high)],shade(face.floor.material==='glass'?material:'#526d79',illumination*0.8),'#c2d5d333');
            }
        }
        if(this.showLabels){
            context.font='12px system-ui';context.textAlign='center';context.textBaseline='middle';
            const occupiedLabels = [];
            const labelOffsets = [[0,-12],[0,12],[-65,-16],[65,-16],[0,-36],[0,36],[-85,20],[85,20],[-120,-35],[120,-35],[-120,40],[120,40]];
            for (const object of [...model.objects].sort((first,second)=>second.height-first.height)) {
                const [anchorX,anchorY] = project([object.x,object.y,object.height]);
                const textWidth = context.measureText(object.name).width + 12;
                let labelPosition = null;
                for (const [offsetX,offsetY] of labelOffsets) {
                    const centerX = anchorX + offsetX, centerY = anchorY + offsetY;
                    const candidate = { left:centerX-textWidth/2, right:centerX+textWidth/2, top:centerY-10, bottom:centerY+10, centerX, centerY };
                    const outside = candidate.left<4 || candidate.right>viewportWidth-4 || candidate.top<48 || candidate.bottom>viewportHeight-32;
                    const collision = occupiedLabels.some(label=>candidate.left<label.right+3 && candidate.right>label.left-3 && candidate.top<label.bottom+3 && candidate.bottom>label.top-3);
                    if (!outside && !collision) { labelPosition=candidate; break; }
                }
                if (!labelPosition) continue;
                occupiedLabels.push(labelPosition);
                const {left,top,centerX,centerY}=labelPosition;
                context.strokeStyle='#c3d5cd99';context.lineWidth=0.8;context.beginPath();context.moveTo(anchorX,anchorY);context.lineTo(centerX,centerY);context.stroke();
                context.fillStyle='#142026e8';context.fillRect(left,top,textWidth,20);
                context.fillStyle='#eef3ed';context.fillText(object.name,centerX,centerY);
            }
        }
        // North arrow and scale bar.
        context.save();context.translate(37,viewportHeight-48);
        context.strokeStyle='#b8c9cb';context.fillStyle='#b8c9cb';context.lineWidth=1.5;
        const northX=sineYaw*16,northY=-cosineYaw*sinePitch*16;
        context.beginPath();context.moveTo(0,0);context.lineTo(northX,northY);context.stroke();
        context.font='11px system-ui';context.textAlign='center';context.fillText('N',northX,northY-8);context.restore();
        const referenceLength=this.unit==='m'?20*3.280839895:50;
        if(referenceLength*scale<viewportWidth/3){context.strokeStyle='#e3e8e4';context.lineWidth=2;context.beginPath();context.moveTo(viewportWidth-28-referenceLength*scale,viewportHeight-49);context.lineTo(viewportWidth-28,viewportHeight-49);context.stroke();context.fillStyle='#e3e8e4';context.font='11px system-ui';context.textAlign='right';context.fillText(this.unit==='m'?'20 m':'50 ft',viewportWidth-28,viewportHeight-55);}
    }
}
