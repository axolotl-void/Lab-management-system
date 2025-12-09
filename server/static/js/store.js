;(function (App) {
  App.store = {
    fullPcList: [],
    currentPage: 0,
    activeDrawerPcId: null,
    pendingAction: null,
    filterStatus: 'ALL',
    searchTerm: '',
    firstRenderDone: false,
    acState: { temp:24, mode:'cool', swing:false, fan:'auto', devices:[] },
  };
})(window.App = window.App || {});
