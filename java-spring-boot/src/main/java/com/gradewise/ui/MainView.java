package com.gradewise.ui;

import com.gradewise.service.VtuCalculationService;
import com.vaadin.flow.component.html.H1;
import com.vaadin.flow.component.html.Paragraph;
import com.vaadin.flow.component.orderedlayout.VerticalLayout;
import com.vaadin.flow.router.Route;

@Route("")
public class MainView extends VerticalLayout {

    public MainView(VtuCalculationService calculationService) {
        setPadding(true);
        setSpacing(true);
        add(
            new H1("GradeWise — VTU Academic Calculator"),
            new Paragraph("Java 21 + Spring Boot + Vaadin + PostgreSQL Edition. Configure PostgreSQL via SPRING_DATASOURCE_URL to persist student records.")
        );
    }
}
