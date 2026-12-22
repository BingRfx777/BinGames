// Update a game panel only when its generated markup actually changes.
// The cache uses the node identity, so it cannot retain stale detached panels.
(function(root){
  'use strict';
  const cache=new WeakMap();
  root.RenderCache={
    changed(node,markup){return !!node&&cache.get(node)!==markup},
    write(node,markup){
      if(!node||cache.get(node)===markup)return false;
      node.innerHTML=markup;
      cache.set(node,markup);
      return true;
    }
  };
})(window);
