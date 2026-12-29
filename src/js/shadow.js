/* 물건의 실제 모양을 햇빛 방향으로 눌러 편 그림자. 스텐실로 겹친 곳도 한 번만 어둡게 하고, 받는 물건 밖으로 나가지 않게 함 */
export const SUN = new THREE.Vector3(-6.4, 8.6, 18.6); // 햇빛이 오는 쪽

export const DESK_SURFACE = 0, RULES_SURFACE = 2, LOG_SURFACE = 4, CLOTH_SURFACE = 8; // 그림자를 받는 곳을 스텐실에 적는 값
const DESK_SHADE = 1, SHADE = 16; // 이미 그늘진 화소
const SURFACES = RULES_SURFACE | LOG_SURFACE | CLOTH_SURFACE;

/* 이 재질로 그린 곳이 surface로서 그림자를 받게 함 */
export const receiveOn = (material, surface) => Object.assign(material, {
  stencilWrite: true, stencilRef: surface, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp, stencilWriteMask: SURFACES | SHADE,
});
const shadowMaterial = (surface, options) => {
  const onDesk = surface === DESK_SURFACE, shade = onDesk ? DESK_SHADE : SHADE;
  const material = new THREE.MeshBasicMaterial({
    color: onDesk ? '#180b04' : '#2a1c0c', opacity: onDesk ? 0.5 : 0.36, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    stencilWrite: true, stencilRef: surface, stencilFunc: THREE.EqualStencilFunc, stencilFuncMask: onDesk ? shade : SURFACES | shade,
    stencilZPass: THREE.InvertStencilOp, stencilWriteMask: shade, ...options,
  });
  /* 무늬는 윤곽을 자르는 데만 씀. 가장자리의 반투명한 화소가 줄로 남지 않게 함 */
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', 'if (diffuseColor.a < 0.5 * opacity) discard;\n  diffuseColor.a = opacity;');
  };
  return material;
};
/* 탁자에 바로 놓인 납작한 그림자에 쓰는 재질 */
export const deskShadow = shadowMaterial(DESK_SURFACE);

/* casters의 그림자를 한 평면에 드리움. 물건이 움직이면 lay를 다시 부름 */
export class Shadow extends THREE.Group {
  constructor(surface, casters, options, order = 1) {
    super();
    this.casters = casters;
    this.material = shadowMaterial(surface, options);
    for (const {geometry, isInstancedMesh, instanceMatrix, count} of casters) {
      const mesh = isInstancedMesh ? new THREE.InstancedMesh(geometry, this.material, count) : new THREE.Mesh(geometry, this.material);
      if (isInstancedMesh) mesh.instanceMatrix = instanceMatrix;
      Object.assign(mesh, {matrixAutoUpdate: false, frustumCulled: false, renderOrder: order});
      this.add(mesh);
    }
  }
  /* 평면은 point를 지나고 normal을 향함. casters의 matrixWorld는 이미 맞아 있어야 함 */
  lay(point, normal) {
    const {x, y, z} = SUN, {x: a, y: b, z: c} = normal, k = 1 / SUN.dot(normal), d = point.dot(normal) * k;
    const flatten = new THREE.Matrix4().set(
      1 - x * a * k, -x * b * k, -x * c * k, x * d,
      -y * a * k, 1 - y * b * k, -y * c * k, y * d,
      -z * a * k, -z * b * k, 1 - z * c * k, z * d,
      0, 0, 0, 1,
    );
    this.children.forEach((mesh, i) => {
      mesh.matrix.multiplyMatrices(flatten, this.casters[i].matrixWorld);
      mesh.matrixWorldNeedsUpdate = true;
    });
  }
}
