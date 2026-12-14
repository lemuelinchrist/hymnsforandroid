package com.lemuelinchrist.android.hymns.search;

import android.content.Context;
import android.graphics.Typeface;
import android.os.Bundle;
import android.text.InputType;
import android.util.Log;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.InputMethodManager;
import android.widget.Button;
import android.widget.LinearLayout;

import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.fragment.app.Fragment;
import androidx.recyclerview.widget.DefaultItemAnimator;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import com.lemuelinchrist.android.hymns.HymnGroup;
import com.lemuelinchrist.android.hymns.R;
import com.lemuelinchrist.android.hymns.dao.HymnsDao;

/**
 * Created by lemuelcantos on 1/11/15.
 */
public abstract class TabFragment extends Fragment {

    protected HymnsDao dao;

    protected RecyclerView mRecyclerView;
    protected ViewGroup container;
    protected static HymnGroup selectedHymnGroup;
    protected String savedQuery="";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (getArguments() != null) {
        }
    }

    @Override
    public View onCreateView(LayoutInflater inflater, final ViewGroup container,
                             Bundle savedInstanceState) {
        View rootView = inflater.inflate(R.layout.search_activity_hymn_list, container, false);

        this.container=container;

        mRecyclerView = (RecyclerView) rootView.findViewById(R.id.indexView);

        // Apply window insets to handle bottom navigation bar overlap on Android 15+
        mRecyclerView.setClipToPadding(false);
        ViewCompat.setOnApplyWindowInsetsListener(mRecyclerView, (v, insets) -> {
            Insets systemBars = insets.getInsets(WindowInsetsCompat.Type.systemBars());
            v.setPadding(0, 0, 0, systemBars.bottom);
            return insets;
        });




        mRecyclerView.setLayoutManager(new LinearLayoutManager(getActivity()));
        mRecyclerView.setItemAnimator(new DefaultItemAnimator());

        mRecyclerView.addOnScrollListener(new RecyclerView.OnScrollListener() {
            @Override
            public void onScrolled(RecyclerView recyclerView, int dx, int dy) {
                super.onScrolled(recyclerView, dx, dy);
                Log.d(this.getClass().getName(),"scroll dy = "+dy);
                if(dy!=0) {  // this condition is important. Otherwise the keyboard will hide everytime the Recyclerview refreshes which is an undesired behavior
                    // hide soft keyboard
                    InputMethodManager imm = (InputMethodManager) container.getContext().getSystemService(Context.INPUT_METHOD_SERVICE);
                    if (imm != null) imm.hideSoftInputFromWindow(mRecyclerView.getWindowToken(), 0);
                }
            }
        });

        setRecyclerViewAdapter();

        return rootView;
    }


    public static void setSelectedHymnGroup(HymnGroup hymnGroup) {
        selectedHymnGroup = hymnGroup;

    }

    public abstract int getSearchTabIndex();

    /** the tab's title, a string resource */
    public abstract int getTabName();

    public abstract boolean canBeSearched();

    public abstract void setSearchFilter(String filter);

    public abstract int getIcon();

    public void setSavedQuery(String savedQuery) {
        this.savedQuery = savedQuery;
    }

    public String getSavedQuery() {
        return savedQuery;
    }

    /** Replaces the RecyclerView adapter and closes the previous adapter's cursor, if any. */
    protected void setAdapter(RecyclerView.Adapter<?> adapter) {
        if (mRecyclerView == null) return;
        RecyclerView.Adapter<?> previous = mRecyclerView.getAdapter();
        mRecyclerView.setAdapter(adapter);
        if (previous instanceof HymnCursorAdapter && previous != adapter) {
            ((HymnCursorAdapter) previous).changeCursor(null);
        }
    }

    @Override
    public void onDestroyView() {
        setAdapter(null);
        cleanUp();
        super.onDestroyView();
    }

    public void cleanUp() {
        // dao is only opened once the tab's view has been created
        if (dao != null) dao.close();
    }

    /** One choice of the row above a list (the Search tab's lists and books, the Hymn Numbers tab's By number / By category). */
    protected static void addChoice(LinearLayout choices, String label, boolean on, View.OnClickListener onClick) {
        Button b = new Button(choices.getContext(), null, android.R.attr.borderlessButtonStyle);
        b.setAllCaps(false);
        b.setText(label);
        b.setTextColor(ContextCompat.getColor(b.getContext(), on ? R.color.choice_on : R.color.choice_off));
        b.setTypeface(null, on ? Typeface.BOLD : Typeface.NORMAL);
        b.setSelected(on);   // TalkBack says which choice is on, not only the colour shows it
        b.setOnClickListener(onClick);
        choices.addView(b);
    }

    public int getInputType() {
        return InputType.TYPE_CLASS_TEXT;
    }

    private void setRecyclerViewAdapter() {
        dao = new HymnsDao(container.getContext());
        dao.open();

        setSearchFilter(savedQuery);

    }

}
