// Extracted without modification from the pinned native HLS shared module:
// 5e689e2b01672bf33996e75d5e372ff6-CS37gZfS.js
// SHA-256: 7d0bbd592c13785010d305084d9bc2ec0eb3c4b15919f4863dcd80b8146d44ee
// Keep the original lookup helpers as well as the selector so regression tests
// exercise timestamp lookup, rather than mocking the selected fragment.
module.exports = String.raw`
const BinarySearch={search:function(e,t){let n=0,r=e.length-1,i=null,a=null;for(;n<=r;){i=(n+r)/2|0,a=e[i];let o=t(a);if(o>0)n=i+1;else if(o<0)r=i-1;else return a}return null}};
function findFragmentByPTS(e,t,n=0,r=0,i=.005){let a=null;if(e){a=t[1+e.sn-t[0].sn]||null;let r=e.endDTS-n;r>0&&r<15e-7&&(n+=15e-7),a&&e.level!==a.level&&a.end<=e.end&&(a=t[2+e.sn-t[0].sn]||null)}else n===0&&t[0].start===0&&(a=t[0]);if(a&&((!e||e.level===a.level)&&fragmentWithinToleranceTest(n,r,a)===0||fragmentWithinFastStartSwitch(a,e,Math.min(i,r))))return a;let o=BinarySearch.search(t,fragmentWithinToleranceTest.bind(null,n,r));return o&&(o!==e||!a)?o:a}
function fragmentWithinFastStartSwitch(e,t,n){if(t&&t.start===0&&t.level<e.level&&(t.endPTS||0)>0){let r=t.tagList.reduce((e,t)=>(t[0]===` + '`INF`' + String.raw`&&(e+=parseFloat(t[1])),e),n);return e.start<=r}return!1}
function fragmentWithinToleranceTest(e=0,t=0,n){if(n.start<=e&&n.start+n.duration>e)return 0;let r=Math.min(t,n.duration+(n.deltaPTS?n.deltaPTS:0));return n.start+n.duration-r<=e?1:n.start-r>e&&n.start?-1:0}
({getFragmentAtPosition(e,t,n){let{config:r}=this,{fragPrevious:i}=this,{fragments:a,endSN:o}=n,{fragmentHint:s}=n,{maxFragLookUpTolerance:c}=r,l=n.partList,u=!!(this.loadingParts&&l!=null&&l.length&&s);u&&!this.bitrateTest&&l[l.length-1].fragment.sn===s.sn&&(a=a.concat(s),o=s.sn);let d;if(e<t){var f;let n=e<this.lastCurrentTime||e>t-c||(f=this.media)!=null&&f.paused||!this.startFragRequested?0:c;d=findFragmentByPTS(i,a,e,n)}else d=a[a.length-1];if(d){let e=d.sn-n.startSN,t=this.fragmentTracker.getState(d);if((t===FragmentState.OK||t===FragmentState.PARTIAL&&d.gap)&&(i=d),i&&d.sn===i.sn&&(!u||l[0].fragment.sn>d.sn||!n.live)&&d.level===i.level){let t=a[e+1];d=d.sn<o&&this.fragmentTracker.getState(t)!==FragmentState.OK?t:null}}return d}}).getFragmentAtPosition;
`;
